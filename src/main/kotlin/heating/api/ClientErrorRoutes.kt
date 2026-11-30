package heating.api

import heating.ApiException
import heating.HeatingApp
import heating.auth.Caller
import heating.heatingJson
import heating.untrustedLine
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.auth.principal
import io.ktor.server.request.receiveChannel
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.post
import io.ktor.utils.io.readAvailable
import kotlinx.serialization.Serializable
import org.slf4j.LoggerFactory
import java.time.Instant

private val log = LoggerFactory.getLogger("heating.web")

/** openapi: ClientError. What went wrong in someone's browser. */
@Serializable
data class ClientError(
    val message: String,
    val page: String? = null,
    val stack: String? = null,
    val appVersion: String? = null,
    val stage: String? = null,
    val uploadId: String? = null,
    val fileSize: Long? = null,
    val webgl: String? = null,
)

private const val MAX_BODY = 64 * 1024
private const val MAX_LINE = 8 * 1024
private const val PER_MINUTE = 30

/** At most [PER_MINUTE] reports from one person in any minute. */
private class ReportLimit {
    private val recent = HashMap<String, ArrayDeque<Instant>>()

    @Synchronized
    fun allow(who: String, now: Instant): Boolean {
        val times = recent.getOrPut(who) { ArrayDeque() }
        while (times.firstOrNull()?.isBefore(now.minusSeconds(60)) == true) times.removeFirst()
        if (times.size >= PER_MINUTE) return false
        times.addLast(now)
        return true
    }
}

/** Query strings and fragments can carry secrets, so addresses are logged without them. */
private val QUERY = Regex("""(?<=[A-Za-z0-9_/.\-])[?#][^\s):'"]*(?=(:\d+)*)""")

private fun clean(text: String, max: Int) = untrustedLine(text.replace(QUERY, ""), max)

/** Errors from the web app, written to the service's log. Anyone signed in may send them. */
fun Route.clientErrorRoutes(heating: HeatingApp) {
    val limit = ReportLimit()
    post("/api/client-errors") {
        val who = call.principal<Caller>()?.username ?: "unknown"
        if (!limit.allow(who, heating.now().toInstant())) {
            call.response.header(HttpHeaders.RetryAfter, "60")
            return@post call.respond(HttpStatusCode.TooManyRequests, ApiError("too many error reports"))
        }
        val channel = call.receiveChannel()
        val body = ByteArray(MAX_BODY + 1)
        var read = 0
        while (read < body.size) {
            val n = channel.readAvailable(body, read, body.size - read)
            if (n < 0) break
            read += n
        }
        if (read > MAX_BODY) return@post call.respond(HttpStatusCode.PayloadTooLarge, ApiError("report too large"))
        val report = runCatching { heatingJson.decodeFromString<ClientError>(body.decodeToString(0, read)) }
            .getOrElse { throw ApiException.badRequest("not an error report") }
        val facts = listOfNotNull(
            "page ${clean(report.page ?: "-", 200)}",
            report.stage?.let { "stage ${clean(it, 40)}" },
            report.uploadId?.let { "upload ${clean(it, 36)}" },
            report.fileSize?.let { "file $it bytes" },
            report.webgl?.let { "webgl ${clean(it, 200)}" },
            "app ${clean(report.appVersion ?: "-", 40)}",
            "ua ${clean(call.request.headers[HttpHeaders.UserAgent] ?: "-", 200)}",
            "message ${clean(report.message, 1000)}",
            report.stack?.let { "stack ${clean(it, MAX_LINE)}" },
        )
        log.warn("{}", "web error by $who; ${facts.joinToString("; ")}".take(MAX_LINE))
        call.respond(HttpStatusCode.NoContent)
    }
}
