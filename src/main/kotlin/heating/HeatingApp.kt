package heating

import heating.activity.displayName
import heating.notify.ActionTracker
import heating.notify.HeatingAlerts
import heating.notify.NotificationSettings
import heating.notify.PushSender
import java.util.concurrent.Executor
import java.util.concurrent.Executors
import heating.api.roomView
import heating.auth.Passwords
import heating.auth.UserRepository
import heating.auth.UserService
import heating.boost.BoostControl
import heating.demand.DemandControl
import heating.history.HistoryRecorder
import heating.history.HistoryRepository
import heating.holiday.HolidayControl
import heating.groups.GroupService
import heating.house.HouseControl
import heating.holiday.HolidayRepository
import heating.monitoring.KumaReporter
import heating.mqtt.MqttBus
import heating.mqtt.Z2mTopics
import heating.rooms.RoomRepository
import heating.rooms.RoomService
import heating.rooms.ScheduleControl
import heating.rooms.ZoneControl
import heating.sensors.SensorControl
import heating.sensors.SensorRegistry
import heating.store.Store
import heating.valves.ValveCommander
import heating.valves.ValveRegistry
import io.ktor.http.HttpStatusCode
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import java.time.Clock
import java.time.ZonedDateTime

/** Shared JSON settings for the API and the store. */
val heatingJson = Json {
    ignoreUnknownKeys = true
    encodeDefaults = true
}

/** An error that maps straight to an HTTP status and {"error": message}. */
class ApiException(val status: HttpStatusCode, override val message: String) : RuntimeException(message) {
    companion object {
        fun badRequest(message: String) = ApiException(HttpStatusCode.BadRequest, message)
        fun notFound(message: String) = ApiException(HttpStatusCode.NotFound, message)
        fun conflict(message: String) = ApiException(HttpStatusCode.Conflict, message)
        fun unprocessable(message: String) = ApiException(HttpStatusCode.UnprocessableEntity, message)
    }
}

/**
 * Wires the service together. Tests build one with an in-memory bus, a temp store
 * and a controllable clock; production builds one from [Config].
 */
class HeatingApp(
    val config: Config,
    val bus: MqttBus,
    val store: Store,
    val clock: Clock,
    /** Sends a GET to the given URL; wired to a real HTTP client in production. */
    private val httpGet: (String) -> Unit = {},
    /** Phone notifications (Firebase in production); none by default. */
    push: PushSender = PushSender.None,
    /** Where notifications are sent from, off the heating's own threads. */
    pushExecutor: Executor = Executors.newSingleThreadExecutor { Thread(it, "push").apply { isDaemon = true } },
    /** Browsers' push services (the JDK's HTTP client in production). */
    webPushHttp: heating.notify.WebPushHttp = heating.notify.WebPushHttp.java(),
    /** The smart gas meter (Glowmarkt in production when Bright credentials are set); none keeps gas an estimate. */
    private val gasMeter: heating.gas.GasMeter? = null,
    /** Where gas readings are fetched, off the tick's thread. */
    private val gasExecutor: Executor = Executors.newSingleThreadExecutor { Thread(it, "gas").apply { isDaemon = true } },
    /** The weather outside for the Live picture (the adapter WEATHER_SOURCE names); none keeps a clear sky. */
    weatherSource: heating.weather.WeatherSource? = null,
    /** Where the weather is fetched, off the tick's thread. */
    weatherExecutor: Executor = Executors.newSingleThreadExecutor { Thread(it, "weather").apply { isDaemon = true } },
) {
    /** Connection settings from the database (seeded from the environment on a first start); only with a [heating.mqtt.ReconnectingMqttBus]. */
    private val savedConnection = (bus as? heating.mqtt.ReconnectingMqttBus)?.let { heating.setup.ConnectionSettings(store, config) }
    val topics = Z2mTopics(savedConnection?.baseTopic() ?: config.z2mBaseTopic)
    val changes = ChangeNotifier()
    val valves = ValveRegistry(bus, topics, changes, clock)
    val commander = ValveCommander(bus, topics, clock::instant)
    val rooms = RoomService(RoomRepository(store), valves, commander, changes)
    val holidays = HolidayRepository(store)
    val actions = ActionTracker(clock::instant)
    val activity = heating.activity.ActivityLog(config.dbPath, clock::instant)
    val houseModel = heating.house.HouseModelStore(config.dbPath)
    val boilerOverride = heating.boiler.BoilerOverride(store)
    val zones = ZoneControl(rooms, commander, ::now, holidays::current, actions, activity, forcedOff = { boilerOverride.on })
    val boostSettings = heating.boost.BoostSettingsRepository(store)
    val boosts = BoostControl(rooms, zones, commander, holidays, ::now, actions, activity, { boostSettings.get().defaultTarget }) { valves.timer(it)?.target }
    val holiday = HolidayControl(holidays, boosts, zones, changes, config.timezone, ::now, activity)
    val schedules = ScheduleControl(rooms, zones, valves, commander, ::now, actions, activity)
    val reconciler = heating.valves.ValveReconciler(valves, rooms, zones, commander, clock::instant, activity, schedules::awaitingJudgement)
    val house = HouseControl(rooms, zones, boosts, activity)
    val groups = GroupService(store, rooms, changes)
    val sensors = SensorRegistry(bus, topics, changes, clock)
    val roomSensors = SensorControl(rooms, sensors, commander, clock::instant)
    val demand = DemandControl(bus, rooms, valves, zones, commander, changes, ::now, roomSensors::temperatureOf, config.boilerMinRun, config.boilerMinRest, activity)
    val history = HistoryRepository(config.dbPath)
    val historyRecorder = HistoryRecorder(history, changes, clock::instant, ::roomSamples, { demand.state().state })
    val users = UserService(UserRepository(store), Passwords(config.passwordIterations), config.apiToken, clock::instant, heating.auth.SessionRepository(store)).also { users ->
        users.onSession { e ->
            val detail = if (e.value == "out") e.detail?.let { displayName(it) } else e.detail
            activity.record("session", displayName(e.username), null, kotlinx.serialization.json.JsonPrimitive(e.value), detail, adminOnly = true)
        }
    }
    val notificationSettings = NotificationSettings(store)
    val webPush = heating.notify.WebPush(store, config.webPushContact, webPushHttp, clock::instant)
    val ignoredDevices = heating.devices.IgnoredDevices(store)
    val energySettings = heating.energy.EnergySettingsRepository(store)
    val monitoredMeters = heating.energy.MonitoredMeters(store)
    val energyAreas = heating.energy.EnergyAreas(store)
    val meterLabels = heating.energy.MeterLabels(store)
    val meterScales = heating.energy.MeterScales(store)
    val meters = heating.energy.MeterRegistry(bus, topics, clock) { meterScales.of(it) }
    val energyHistory = heating.energy.EnergyHistory(config.dbPath)
    /** The solar inverter and battery; nothing reports to it until the inverter is connected. */
    val inverter = heating.energy.Inverter(changes, clock)
    val weather = heating.weather.Weather(weatherSource, weatherExecutor, clock, changes)
    val livePower = heating.energy.LivePower(
        meters, energySettings, monitoredMeters, { id -> runCatching { rooms.get(id).name }.getOrNull() },
        energyHistory, config.timezone, changes, clock, energyAreas, inverter, weather::now,
        { meterLabels.of(it) }, { it.name in ignoredDevices || it.device in ignoredDevices },
    )
    val meterRecorder = heating.energy.MeterRecorder(energyHistory, meters, energySettings, monitoredMeters, clock::instant, energyAreas) { meterScales.of(it) }
    val gasReadings = heating.gas.GasReadings(config.dbPath)
    val gasDays = heating.gas.GasDayReport(gasReadings, history, energySettings, config.timezone)
    /** Keeps the prices at the Bright tariff when asked to; null without a Bright account. */
    val priceSync = gasMeter?.let { heating.gas.PriceSync(it, energySettings, activity, gasExecutor, clock::instant) }
    val energyDashboards = heating.energy.EnergyDashboards(history, energyHistory, energySettings, monitoredMeters, meters, rooms::list, ::now, energyAreas::list, gasReadings, gasDays::measuredBoilerKw)
    val energyFlow = heating.energy.EnergyFlowReport(energyDashboards, history, rooms::list, meterLabels::of)
    val roomPlugs = heating.energy.RoomPlugsReport(energyHistory, energySettings, monitoredMeters, meters, ::now)
    val roomEnergyHistory = heating.energy.RoomEnergyHistoryReport(energyHistory, config.timezone, clock)
    val houseHistory = heating.energy.HouseHistoryReport(energyHistory, energySettings, config.timezone, clock)
    val energyUsed = heating.energy.EnergyUsedReport(energyHistory, energySettings, monitoredMeters, energyAreas::list, rooms::list, meterLabels::of, config.timezone, clock::instant)
    val energyTotals = heating.energy.EnergyTotalsReport(energyHistory, energySettings, config.timezone, clock, gasReadings)
    val energyUsage = heating.energy.EnergyUsageReport(energyHistory, energySettings, monitoredMeters, config.timezone, clock, energyAreas::list)
    val deliveries = heating.notify.Deliveries(config.dbPath, heating.notify.PushTransport(notificationSettings, push, webPush), pushExecutor, clock::instant)
    val alerts = HeatingAlerts(
        users, notificationSettings, deliveries, actions, clock::instant,
        zoneName = { zone -> rooms.list().firstOrNull { it.id == zone.roomId }?.zoneName(zone.id) ?: zone.id },
        target = { zone -> zones.effectiveTarget(zone.settings) },
        temperature = demand::zoneTemperature,
    )

    val areaAlerts = heating.energy.AreaAlerts(
        store, { livePower.now().areas }, alerts::toPeople,
        everyone = { users.list().filter { it.admin || it.energy }.map { it.id } },
    )
    val eventLog = heating.events.EventLog(config.dbPath)
    val rules = heating.rules.Rules(store, clock::instant, deliveries, heating.rules.RuleHistory(config.dbPath), everyone = { users.list().map { it.id } }, z2mBase = { topics.base }, zone = config.timezone)
    val ruleSuggestions = heating.rules.RuleSuggestions(topics)
    val events = heating.events.EventRecorder(bus, eventLog, store, clock, config.eventFlushMillis, maxBytes = config.eventMaxBytes)
    /** Connection setup (broker and Zigbee2MQTT); null when the bus is not swappable, as in most tests. */
    val setup = (bus as? heating.mqtt.ReconnectingMqttBus)?.let { link ->
        heating.setup.SetupService(
            savedConnection!!, link, topics, config,
            registered = { id -> notificationSettings.devicesOf(id).isNotEmpty() || webPush.subscriptionsFor(id).isNotEmpty() },
            notify = { id, title, body -> alerts.toPeople(listOf(id), title, body) },
            changed = { changes.emit(Change.StatusChanged) },
        )
    }
    val boiler = heating.boiler.BoilerControl(boilerOverride, rooms, zones, boosts, demand, changes, ::now, activity, alerts)

    private val offlineActivity = heating.activity.OfflineActivity(activity, rooms, valves, sensors, meters, monitoredMeters)

    init {
        activity.onAdded { changes.emit(Change.ActivityAdded(it)) }
        changes.subscribe { change ->
            if (change is Change.RoomDeleted) {
                users.forgetRoom(change.roomId)
                monitoredMeters.roomDeleted(change.roomId)
            }
        }
    }

    /** Local time in the configured time zone. */
    fun now(): ZonedDateTime = ZonedDateTime.now(clock).withZoneSameInstant(config.timezone)

    fun start() {
        rooms.start()
        users.grantLegacyMembers(rooms.list().map { it.id })
        groups.start()
        valves.start()
        schedules.start()
        reconciler.start()
        periodic += schedules.blockChanges
        periodic += reconciler.tick
        periodic += schedules.settledKnobs
        periodic += holiday.transitions
        periodic += boosts.expiry
        periodic += Periodic { valves.markSilent(VALVE_SILENCE_LIMIT) }
        roomSensors.start()
        sensors.start()
        offlineActivity.start()
        meters.onRemoved { removed ->
            val meter = removed.name
            // The notice names the Zigbee2MQTT device, once, even when both of its clamps had a job.
            val notice = "${removed.device} was removed from Zigbee2MQTT"
            if (energySettings.get().electricityMeter == meter) actionLog.info("house meter {} removed from Zigbee2MQTT", meter)
            energySettings.meterRemoved(meter, notice)
            monitoredMeters.meterRemoved(meter)
            meterLabels.meterRemoved(meter)
            meterScales.meterRemoved(meter)
            energyAreas.meterRemoved(meter)?.let { area ->
                actionLog.info("whole-area meter {} of {} removed from Zigbee2MQTT", meter, area.id)
                energySettings.update { if (notice in it.notices) it else it.copy(notices = it.notices + notice) }
            }
        }
        // A new factor re-reads the latest values; the recorder counts no jump in the total when it changes.
        meterScales.onChanged { name, old, new -> meters.rescale(name); meterRecorder.rebase(name, new / old) }
        livePower.start()
        meters.start()
        meterRecorder.start()
        // After the registries, which hear the same message first: a device that left Zigbee2MQTT is no longer ignored,
        // nor monitored (one that left while the service was down is not in the registry to be removed).
        bus.subscribe(topics.bridgeDevices) { _, payload ->
            if (runCatching { Json.parseToJsonElement(payload) }.getOrNull() is JsonArray) {
                ignoredDevices.prune { valves[it] != null || sensors[it] != null || meters[it] != null }
                monitoredMeters.prune { meters[it] != null }
            }
        }
        periodic += meterRecorder.tick
        gasMeter?.let { periodic += heating.gas.GasSync(it, gasReadings, gasExecutor).tick }
        priceSync?.let { periodic += it.tick }
        periodic += livePower.tick
        periodic += weather.tick
        periodic += areaAlerts.tick
        events.start()
        rules.start(bus)
        ruleSuggestions.start(bus)
        periodic += rules.tick
        periodic += events.retention
        periodic += Periodic { sensors.markSilent(SENSOR_SILENCE_LIMIT) }
        periodic += roomSensors.resend
        config.kumaPushUrl?.let { periodic += KumaReporter(it, valves, httpGet, ::offlineRoomSensors).heartbeat }
        demand.onCallingChanged(alerts::callingChanged)
        demand.start()
        periodic += demand.tick
        periodic += alerts.tick
        periodic += deliveries.tick
        historyRecorder.start()
        periodic += historyRecorder.tick
        (bus as? heating.mqtt.ReconnectingMqttBus)?.let { link -> periodic += Periodic { link.tick() } }
        setup?.connect()
        recover()
    }

    /** Each room's id, temperature and target as the app shows them; independent rooms average their zones' targets. */
    private fun roomSamples() = rooms.list().map { room ->
        val view = roomView(room)
        val target = view.target ?: view.zones.mapNotNull { it.target }.takeIf { it.isNotEmpty() }?.average()
        Triple(room.id, view.current, target)
    }

    private fun offlineRoomSensors(): List<String> =
        rooms.list().mapNotNull { it.sensor }.filter { sensors[it]?.online == false }

    /** After a restart: drop boosts that ran out while down, then push every zone's target to its valves. */
    private fun recover() {
        boosts.expiry.tick(now())
        zones.applyAll()
    }

    /**
     * Periodic jobs (schedule block changes, boost expiry, holiday, demand, polling). Each feature
     * registers its own in [start] or its constructor rather than editing [tick].
     */
    val periodic = mutableListOf<Periodic>()

    /** Called every 5 s in production; tests call it after moving the clock. */
    fun tick() {
        val now = now()
        periodic.forEach { it.tick(now) }
    }
}

/** A valve that has sent nothing for this long is treated as offline. */
private val VALVE_SILENCE_LIMIT = java.time.Duration.ofMinutes(30)

/** A sensor that has sent nothing for this long is treated as offline (they report about every 3 min). */
private val SENSOR_SILENCE_LIMIT = java.time.Duration.ofMinutes(60)

/** Work that runs on every [HeatingApp.tick]. */
fun interface Periodic {
    fun tick(now: ZonedDateTime)
}
