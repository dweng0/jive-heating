package heating

import heating.auth.Passwords
import java.time.Duration
import java.time.ZoneId

/** Service configuration. Every value comes from the environment; nothing is hard-coded. */
data class Config(
    val apiToken: String,
    /** Broker URL that fills in connection setup the first time the service starts with an empty database; none means ask in the app. */
    val mqttUrl: String? = null,
    /** Broker login; none means the broker is reached anonymously. */
    val mqttUsername: String? = null,
    val mqttPassword: String? = null,
    val z2mBaseTopic: String = "zigbee2mqtt",
    val timezone: ZoneId = ZoneId.of("Europe/London"),
    val dbPath: String = "heating.db",
    val port: Int = 8080,
    val kumaPushUrl: String? = null,
    val passwordIterations: Int = Passwords.PRODUCTION_ITERATIONS,
    /** Built web app to serve at /, or null for API only. */
    val webDir: String? = null,
    /** Android app (APK) offered for download to signed-in people, or null for none. */
    val androidApk: String? = null,
    /** Once the boiler fires it stays on at least this long, so it never short-cycles. */
    val boilerMinRun: Duration = Duration.ofMinutes(4),
    /** Once the boiler stops it stays off at least this long. */
    val boilerMinRest: Duration = Duration.ofMinutes(5),
    /** Firebase service-account key file for phone notifications; none means no notifications. */
    val fcmServiceAccountFile: String? = null,
    /** mailto: or https: address push services can reach the owner at; none means no Web Push to browsers. */
    val webPushContact: String? = null,
    /** Bright app (Glowmarkt) sign-in for the smart gas meter; none keeps gas an estimate from boiler hours. */
    val brightUsername: String? = null,
    val brightPassword: String? = null,
    /** How often queued MQTT events are written to the event log; 0 writes only when asked (tests). */
    val eventFlushMillis: Long = 500,
    /** The event log is trimmed to this many bytes, oldest first. */
    val eventMaxBytes: Long = heating.events.EventRecorder.MAX_BYTES,
    /** Key that encrypts saved secrets (the broker password) in the database. */
    val secretKey: String? = null,
    /** How long Zigbee2MQTT discovery listens for bridges, and how long it keeps listening after the first one. */
    val discoverWait: Duration = Duration.ofSeconds(5),
    val discoverGrace: Duration = Duration.ofMillis(500),
    /** Where the Live picture's weather comes from; null for none (a clear sky). */
    val weather: WeatherSettings? = null,
    /** The biggest house model an admin may upload. */
    val houseModelMaxBytes: Long = 150L * 1024 * 1024,
) {
    /** The weather adapter [weather] names, or null for none. */
    fun weatherSource(): heating.weather.WeatherSource? = when (val w = weather) {
        null -> null
        is WeatherSettings.HomeAssistant -> heating.weather.HomeAssistantWeather(w.url, w.token, w.entity)
    }

    companion object {
        /** WEATHER_SOURCE picks the adapter; each adapter reads its own settings and names any that are missing. */
        private fun weatherFrom(env: Map<String, String>): WeatherSettings? {
            fun need(name: String) = env[name]?.takeIf { it.isNotBlank() } ?: throw IllegalStateException("WEATHER_SOURCE needs $name")
            return when (val source = env["WEATHER_SOURCE"]?.takeIf { it.isNotBlank() }?.lowercase()) {
                null, "none" -> null
                "homeassistant" -> WeatherSettings.HomeAssistant(need("HA_URL"), need("HA_TOKEN"), need("HA_WEATHER_ENTITY"))
                else -> throw IllegalStateException("WEATHER_SOURCE \"$source\" is not known; use homeassistant or none")
            }
        }

        fun fromEnv(env: Map<String, String> = System.getenv()): Config {
            val token = env["HEATING_API_TOKEN"]?.takeIf { it.isNotBlank() }
                ?: throw IllegalStateException("HEATING_API_TOKEN must be set")
            val mqttUsername = env["MQTT_USERNAME"]?.takeIf { it.isNotBlank() }
            val mqttPassword = env["MQTT_PASSWORD"]?.takeIf { it.isNotEmpty() }
            check(mqttPassword == null || mqttUsername != null) { "MQTT_PASSWORD needs MQTT_USERNAME" }
            val brightUsername = env["BRIGHT_USERNAME"]?.takeIf { it.isNotBlank() }
            val brightPassword = env["BRIGHT_PASSWORD"]?.takeIf { it.isNotEmpty() }
            check((brightUsername == null) == (brightPassword == null)) { "BRIGHT_USERNAME and BRIGHT_PASSWORD go together" }
            return Config(
                apiToken = token,
                mqttUrl = env["MQTT_URL"]?.takeIf { it.isNotBlank() },
                secretKey = env["HEATING_SECRET_KEY"]?.takeIf { it.isNotBlank() },
                mqttUsername = mqttUsername,
                mqttPassword = mqttPassword,
                z2mBaseTopic = env["Z2M_BASE_TOPIC"] ?: "zigbee2mqtt",
                timezone = ZoneId.of(env["HEATING_TIMEZONE"] ?: "Europe/London"),
                dbPath = env["HEATING_DB_PATH"] ?: "heating.db",
                port = env["PORT"]?.toInt() ?: 8080,
                kumaPushUrl = env["KUMA_PUSH_URL"]?.takeIf { it.isNotBlank() },
                webDir = env["WEB_DIR"]?.takeIf { it.isNotBlank() },
                androidApk = env["ANDROID_APK"]?.takeIf { it.isNotBlank() },
                boilerMinRun = Duration.ofMinutes(env["BOILER_MIN_RUN_MINUTES"]?.toLong() ?: 4),
                boilerMinRest = Duration.ofMinutes(env["BOILER_MIN_REST_MINUTES"]?.toLong() ?: 5),
                fcmServiceAccountFile = env["FCM_SERVICE_ACCOUNT_FILE"]?.takeIf { it.isNotBlank() },
                brightUsername = brightUsername,
                brightPassword = brightPassword,
                webPushContact = env["WEBPUSH_CONTACT"]?.takeIf { it.isNotBlank() }?.also {
                    check(it.startsWith("mailto:") || it.startsWith("https://")) { "WEBPUSH_CONTACT must be a mailto: or https: address" }
                },
                weather = weatherFrom(env),
            )
        }
    }
}

/** The settings for each weather adapter. Add a subtype (and a WEATHER_SOURCE value) for a new source. */
sealed interface WeatherSettings {
    /** A Home Assistant weather entity, read with a long-lived access token. */
    data class HomeAssistant(val url: String, val token: String, val entity: String) : WeatherSettings {
        override fun toString() = "HomeAssistant(url=$url, entity=$entity)"   // never logs the token
    }
}
