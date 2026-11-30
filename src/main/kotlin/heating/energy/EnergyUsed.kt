package heating.energy

import heating.ApiException
import heating.rooms.Room
import kotlinx.serialization.Serializable
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** A monitored device's kWh in one room and area; [clamped] for the part that area's whole-area meter measured too. */
data class DeviceUse(val meter: String, val room: String?, val area: String?, val clamped: Boolean, val kwh: Double)

/** A whole-area meter's kWh while it measured [area]. */
data class ClampUse(val area: String, val meter: String, val kwh: Double)

/** How far back the league table looks, counted from now. */
enum class UsedRange(val query: String, val span: Duration) {
    DAY("24h", Duration.ofHours(24)),
    THREE_DAYS("3d", Duration.ofDays(3)),
    WEEK("7d", Duration.ofDays(7)),
    MONTH("30d", Duration.ofDays(30)),
    YEAR("1y", Duration.ofDays(365));

    companion object {
        fun of(name: String?) = entries.firstOrNull { it.query == name }
            ?: throw ApiException.badRequest("range must be 24h, 3d, 7d, 30d or 1y")
    }
}

/**
 * A row of the league table over a past period. [cost] is in pence at today's price; [share] is of the house's use
 * (0..1), null with no house meter; [where] is the room or area an item is in now; [rest] marks "Everything else".
 *
 * openapi: UsedRow
 */
@Serializable
data class UsedRow(
    val key: String,
    val name: String,
    val kwh: Double,
    val cost: Double,
    val share: Double? = null,
    val where: String? = null,
    val rest: Boolean = false,
)

/**
 * What used the electricity over a past period, ranked by item and by place, biggest first. [recordsFrom] is when the
 * records start if that is part way through; [missingMinutes] is time since then with no house reading.
 *
 * openapi: EnergyUsed
 */
@Serializable
data class EnergyUsed(
    val range: String,
    val from: String,
    val to: String,
    val recordsFrom: String? = null,
    val missingMinutes: Int = 0,
    val currency: String,
    val houseKwh: Double? = null,
    val cost: Double? = null,
    val items: List<UsedRow>,
    val rooms: List<UsedRow>,
)

/**
 * Works out [EnergyUsed] from the recorded samples when it is read. Only the house meter, monitored devices and
 * whole-area meters are recorded, so a meter with no job is part of "Everything else".
 */
class EnergyUsedReport(
    private val history: EnergyHistory,
    private val settings: EnergySettingsRepository,
    private val monitored: MonitoredMeters,
    private val areas: () -> List<EnergyArea>,
    private val rooms: () -> List<Room>,
    private val label: (String) -> String,
    private val timezone: ZoneId,
    private val now: () -> Instant,
) {
    private class Entry(val key: String, val name: String, val kwh: Double, val where: String? = null)

    fun of(range: UsedRange): EnergyUsed {
        val to = now()
        val from = to.minus(range.span)
        val prices = settings.get()
        val devices = history.deviceUse(from, to)
        val clamps = history.clampUse(from, to)
        val roomNames = rooms().associate { it.id to it.name }
        val areaList = areas()
        val areaNames = areaList.associate { it.id to it.name }

        val first = history.earliest()
        val recordsFrom = first?.takeIf { it > from.plus(MeterRecorder.SAMPLE_INTERVAL) }
        // A sample covers the five minutes before it, so the records start that long before the first.
        val start = maxOf(from, first?.minus(MeterRecorder.SAMPLE_INTERVAL) ?: to)
        val house = if (prices.electricityMeter == null) null else history.samples(from, to).filter { it.at > from }
        val houseKwh = house?.sumOf { it.kwh ?: 0.0 }
        // As on the dashboard: everything else takes off each clamp's figure, and each plug not behind one.
        val accounted = clamps.sumOf { it.kwh } + devices.filterNot { it.clamped }.sumOf { it.kwh }
        val rest = houseKwh?.let { (it - accounted).coerceAtLeast(0.0) }

        val byMeter = (devices.map { it.meter to it.kwh } + clamps.map { it.meter to it.kwh })
            .groupBy({ it.first }, { it.second })
        val items = byMeter.map { (meter, kwh) ->
            val measuring = areaList.firstOrNull { it.wholeMeter == meter }?.id
            val where = roomNames[monitored.roomOf(meter)] ?: areaNames[measuring ?: monitored.areaOf(meter)]
            Entry(meter, label(meter), kwh.sum(), where)
        }

        // A room is its monitored devices; an area its clamp plus its plugs in no room that the clamp did not measure.
        val inRoom = devices.filter { it.room != null && it.room in roomNames }
        val roomless = devices - inRoom.toSet()
        val places = inRoom.groupBy { it.room!! }.map { (id, used) -> Entry("room:$id", roomNames.getValue(id), used.sumOf { it.kwh }) }
        val areaParts = clamps.map { it.area to it.kwh } +
            roomless.filter { it.area != null }.map { it.area!! to if (it.clamped) 0.0 else it.kwh }
        val areaPlaces = areaParts.filter { it.first in areaNames }.groupBy({ it.first }, { it.second })
            .map { (id, kwh) -> Entry("area:$id", areaNames.getValue(id), kwh.sum()) }
        val loose = roomless.filter { it.area == null }
        val notInARoom = if (loose.isEmpty()) emptyList() else listOf(Entry("not-in-a-room", "Not in a room", loose.sumOf { it.kwh }))

        return EnergyUsed(
            range = range.query,
            from = format(from),
            to = format(to),
            recordsFrom = recordsFrom?.let { format(it) },
            missingMinutes = if (house == null || first == null) 0 else EnergyDashboards.missingMinutes(start, to, to, house),
            currency = prices.currency,
            houseKwh = houseKwh?.let { round(it, 2) },
            cost = houseKwh?.let { round(it * prices.electricityPencePerKwh, 1) },
            items = rank(items, houseKwh, rest, prices.electricityPencePerKwh),
            rooms = rank(places + areaPlaces + notInARoom, houseKwh, rest, prices.electricityPencePerKwh),
        )
    }

    /** Biggest first: what used something, then "Everything else", then what used nothing, by name. */
    private fun rank(entries: List<Entry>, house: Double?, rest: Double?, pence: Double): List<UsedRow> {
        fun row(e: Entry, isRest: Boolean = false) = UsedRow(
            e.key, e.name, round(e.kwh, 2), round(e.kwh * pence, 1),
            house?.takeIf { it > 0 }?.let { (e.kwh / it).coerceAtMost(1.0) }, e.where, isRest,
        )
        val byName = compareBy<Entry, String>(String.CASE_INSENSITIVE_ORDER) { it.name }
        val (used, unused) = entries.partition { it.kwh >= SHOWS_AS_USE }
        return used.sortedWith(compareByDescending<Entry> { it.kwh }.then(byName)).map { row(it) } +
            listOfNotNull(rest?.let { row(Entry("everything-else", "Everything else", it), true) }) +
            unused.sortedWith(byName).map { row(it) }
    }

    private fun format(at: Instant) = at.atZone(timezone).format(DateTimeFormatter.ISO_OFFSET_DATE_TIME)

    private fun round(v: Double, places: Int) = BigDecimal.valueOf(v).setScale(places, RoundingMode.HALF_UP).toDouble()

    private companion object {
        /** Under this a row rounds to 0.00 kWh. */
        const val SHOWS_AS_USE = 0.005
    }
}
