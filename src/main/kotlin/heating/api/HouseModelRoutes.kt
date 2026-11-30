package heating.api

import heating.ApiException
import heating.Actor
import heating.HeatingApp
import heating.actionLog
import heating.auth.Caller
import heating.house.Glb
import heating.untrustedLine
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.auth.principal
import io.ktor.server.request.receiveChannel
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondFile
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.put
import io.ktor.server.routing.route
import io.ktor.utils.io.readAvailable
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import org.slf4j.LoggerFactory
import java.util.UUID

private val log = LoggerFactory.getLogger("heating.house")

@Serializable
data class HouseModelView(val uploaded: Boolean, val size: Long? = null, val uploadedAt: String? = null, val maxBytes: Long, val uploadId: String? = null)

@Serializable
data class HouseUploadError(val error: String, val uploadId: String)

private class Refused(val status: HttpStatusCode, message: String) : Exception(message)

private fun megabytes(bytes: Long) = "${bytes / (1024 * 1024)} MB"

private val UPLOAD_ID = Regex("[A-Za-z0-9-]{8,36}")

/** The admin's 3D model of their home (admin only; see [heatingModule]). */
fun Route.houseModelRoutes(heating: HeatingApp) = route("/api/house-model") {
    val models = heating.houseModel
    val limit = heating.config.houseModelMaxBytes

    fun view(uploadId: String? = null) =
        if (models.exists()) HouseModelView(true, models.size, models.uploadedAt.toString(), limit, uploadId)
        else HouseModelView(false, maxBytes = limit, uploadId = uploadId)

    get { call.respond(view()) }

    get("/file") {
        if (!models.exists()) throw ApiException.notFound("no house model has been uploaded")
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.response.header("X-Content-Type-Options", "nosniff")
        call.respondFile(models.file)
    }

    // The body is the GLB itself. The web app chooses the upload id, so it can name an upload whose connection dropped.
    put { call.receiveModel(heating, limit) { id -> view(id) } }

    delete {
        if (models.exists()) {
            models.remove()
            call.acting { actionLog.info("house model removed by {}", Actor.name) }
        }
        call.respond(HttpStatusCode.NoContent)
    }
}

private suspend fun ApplicationCall.receiveModel(heating: HeatingApp, limit: Long, view: (String) -> HouseModelView) {
    val id = request.headers["X-Upload-Id"]?.takeIf(UPLOAD_ID::matches) ?: UUID.randomUUID().toString().take(8)
    val who = principal<Caller>()?.username ?: "unknown"
    val declared = request.headers[HttpHeaders.ContentLength]?.toLongOrNull()
    val name = untrustedLine(request.headers["X-File-Name"] ?: "-", 100).replace(Regex("[^A-Za-z0-9 ._()@-]"), "?")
    val started = System.nanoTime()
    var received = 0L
    fun took() = (System.nanoTime() - started) / 1_000_000
    log.info("house model upload {} started by {}: file {}, {}", id, who, name, declared?.let { "$it bytes" } ?: "size not given")
    response.header("X-Upload-Id", id)

    val models = heating.houseModel
    val part = models.partFile(id)
    val tooBig = "the model is over the size limit of ${megabytes(limit)}"
    try {
        if (declared != null && declared > limit) throw Refused(HttpStatusCode.PayloadTooLarge, tooBig)
        val body = receiveChannel()
        withContext(Dispatchers.IO) {
            part.outputStream().use { out ->
                val buffer = ByteArray(64 * 1024)
                while (true) {
                    val n = body.readAvailable(buffer, 0, buffer.size)
                    if (n < 0) break
                    received += n
                    if (received > limit) throw Refused(HttpStatusCode.PayloadTooLarge, tooBig)
                    out.write(buffer, 0, n)
                }
            }
        }
        body.closedCause?.let { throw it }
        if (declared != null && received < declared) {
            throw Refused(HttpStatusCode.BadRequest, "the connection dropped: $received of $declared bytes arrived")
        }
        Glb.problem(part)?.let { throw Refused(HttpStatusCode.BadRequest, it) }
        models.install(part)
        log.info("house model upload {} saved: {} bytes in {} ms", id, received, took())
        actionLog.info("house model uploaded by {} ({} bytes, upload {})", who, received, id)
        respond(view(id))
    } catch (e: Refused) {
        log.warn("house model upload {} refused after {} bytes, {} ms: {}", id, received, took(), e.message)
        respond(e.status, HouseUploadError(e.message!!, id))
    } catch (e: CancellationException) {
        log.warn("house model upload {} failed after {} bytes, {} ms: connection closed", id, received, took(), e)
        throw e
    } catch (e: Exception) {
        log.error("house model upload {} failed after {} bytes, {} ms", id, received, took(), e)
        respond(HttpStatusCode.InternalServerError, HouseUploadError("the model could not be saved; the server log has the details", id))
    } finally {
        part.delete()
    }
}
