package heating.house

import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import heating.testing.TestHeating
import heating.testing.anonymous
import io.ktor.client.HttpClient
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.client.statement.readRawBytes
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.server.testing.ApplicationTestBuilder
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.boolean
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.slf4j.LoggerFactory
import java.io.File
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.time.Duration
import kotlin.test.Test
import kotlin.test.assertContentEquals
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertTrue

/** A GLB holding just [json], padded as the format asks. */
fun glb(json: String = """{"asset":{"version":"2.0"}}""", version: Int = 2): ByteArray {
    var chunk = json.toByteArray()
    while (chunk.size % 4 != 0) chunk += ' '.code.toByte()
    val total = 12 + 8 + chunk.size
    return ByteBuffer.allocate(total).order(ByteOrder.LITTLE_ENDIAN)
        .putInt(0x46546C67).putInt(version).putInt(total)
        .putInt(chunk.size).putInt(0x4E4F534A).put(chunk).array()
}

private class Logged : AutoCloseable {
    private val root = LoggerFactory.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME) as Logger
    private val appender = ListAppender<ILoggingEvent>().apply { start() }
    init { root.addAppender(appender) }
    val events: List<ILoggingEvent> get() = appender.list.toList()
    val lines: List<String> get() = events.map { it.formattedMessage }
    override fun close() { root.detachAppender(appender) }
}

private suspend fun HttpClient.upload(bytes: ByteArray, name: String = "home.glb", id: String? = null): HttpResponse =
    put("/api/house-model") {
        contentType(ContentType("model", "gltf-binary"))
        header("X-File-Name", name)
        id?.let { header("X-Upload-Id", it) }
        setBody(bytes)
    }

private suspend fun HttpResponse.json() = Json.parseToJsonElement(bodyAsText()).jsonObject

private suspend fun HttpClient.uploaded() = get("/api/house-model").json()["uploaded"]!!.jsonPrimitive.boolean

private suspend fun ApplicationTestBuilder.member(admin: HttpClient): String {
    admin.post("/api/admin/users") {
        contentType(ContentType.Application.Json)
        setBody("""{"username":"sam","password":"correct horse battery","admin":false}""")
    }
    val session = anonymous.post("/api/auth/login") {
        contentType(ContentType.Application.Json)
        setBody("""{"username":"sam","password":"correct horse battery"}""")
    }.json()
    return session["token"]!!.jsonPrimitive.content
}

private fun TestHeating.leftovers() = File(dbPath).parentFile.listFiles { f -> f.name.startsWith(File(dbPath).name + ".house") }!!.map { it.name }

class HouseModelTest {
    // BDD: House picture is kept to admins
    @Test
    fun `house model is kept to admins`() = TestHeating().api { client ->
        client.upload(glb())
        val sam = member(client)
        assertEquals(HttpStatusCode.Forbidden, anonymous.get("/api/house-model") { bearerAuth(sam) }.status)
        assertEquals(HttpStatusCode.Forbidden, anonymous.get("/api/house-model/file") { bearerAuth(sam) }.status)
        assertEquals(HttpStatusCode.Unauthorized, anonymous.get("/api/house-model").status)
        assertEquals(HttpStatusCode.Unauthorized, anonymous.get("/api/house-model/file").status)
    }

    // BDD: An admin uploads a GLB house model
    @Test
    fun `an uploaded model is served and kept after a restart`() {
        val t = TestHeating()
        val bytes = glb()
        t.api { client ->
            assertFalse(client.uploaded())
            Logged().use { log ->
                assertEquals(HttpStatusCode.OK, client.upload(bytes).status)
                assertTrue(log.lines.any { "house model uploaded" in it && "by service" in it }, log.lines.toString())
            }
        }
        t.restart()
        t.api { client ->
            assertTrue(client.uploaded())
            assertContentEquals(bytes, client.get("/api/house-model/file").readRawBytes())
        }
    }

    // BDD: A file that is not a self-contained GLB is refused
    @Test
    fun `only a self contained glb is accepted`() = TestHeating().api { client ->
        val good = glb()
        client.upload(good)
        val bad = listOf(
            "v 0 0 0\nv 1 0 0\n".toByteArray(),
            glb(version = 1),
            good.copyOf(good.size - 2),
            glb("""{"asset":{"version":"2.0"},"images":[{"uri":"wall.jpg"}]}"""),
            glb("""{"asset":{"version":"2.0"},"buffers":[{"uri":"https://example.com/a.bin","byteLength":1}]}"""),
            glb("""not json"""),
            glb("""{"asset":{"version":"1.0"}}"""),
            ByteArray(0),
        )
        bad.forEach { bytes ->
            val response = client.upload(bytes)
            assertEquals(HttpStatusCode.BadRequest, response.status)
            assertTrue(response.json()["error"]!!.jsonPrimitive.content.isNotBlank())
        }
        assertContentEquals(good, client.get("/api/house-model/file").readRawBytes())
        assertEquals(HttpStatusCode.OK, client.upload(glb("""{"asset":{"version":"2.0"},"images":[{"uri":"data:image/png;base64,AA=="}]}""")).status)
    }

    // BDD: A house model over the size limit is refused
    @Test
    fun `a model over the limit is refused and not kept`() {
        val t = TestHeating(configure = { it.copy(houseModelMaxBytes = 64) })
        t.api { client ->
            val response = client.upload(glb("""{"asset":{"version":"2.0"},"extras":"${"x".repeat(200)}"}"""))
            assertEquals(HttpStatusCode.PayloadTooLarge, response.status)
            assertTrue("limit" in response.json()["error"]!!.jsonPrimitive.content)
            assertFalse(client.uploaded())
            assertEquals(emptyList(), t.leftovers())
        }
    }

    // BDD: House model changes are refused for members
    @Test
    fun `members cannot upload or remove`() = TestHeating().api { client ->
        client.upload(glb())
        val sam = member(client)
        val put = anonymous.put("/api/house-model") { bearerAuth(sam); setBody(glb()) }
        assertEquals(HttpStatusCode.Forbidden, put.status)
        assertEquals(HttpStatusCode.Forbidden, anonymous.delete("/api/house-model") { bearerAuth(sam) }.status)
        assertTrue(client.uploaded())
    }

    // BDD: Removing the house model brings back the generic house
    @Test
    fun `removing the model deletes the file`() {
        val t = TestHeating()
        t.api { client ->
            client.upload(glb())
            assertEquals(HttpStatusCode.NoContent, client.delete("/api/house-model").status)
            assertFalse(client.uploaded())
            assertEquals(HttpStatusCode.NotFound, client.get("/api/house-model/file").status)
            assertEquals(emptyList(), t.leftovers())
        }
    }

    // BDD: Each house model upload is logged from start to finish
    @Test
    fun `an upload is logged at both ends with its id`() = TestHeating().api { client ->
        Logged().use { log ->
            val bytes = glb()
            val response = client.upload(bytes, name = "my\thouse<.glb", id = "abc12345")
            assertEquals("abc12345", response.json()["uploadId"]!!.jsonPrimitive.content)
            val mine = log.lines.filter { "upload abc12345" in it }
            assertTrue(mine.any { "started by service" in it && "my?house?.glb" in it && "${bytes.size} bytes" in it }, mine.toString())
            assertTrue(mine.any { "saved" in it && " ms" in it }, mine.toString())
        }
    }

    // BDD: A refused or broken upload says why in the log
    @Test
    fun `a refused or failed upload says why and leaves nothing behind`() {
        val t = TestHeating()
        t.api { client ->
            Logged().use { log ->
                val refused = client.upload("nonsense".toByteArray(), id = "abc99999")
                assertEquals("abc99999", refused.json()["uploadId"]!!.jsonPrimitive.content)
                assertTrue(log.lines.any { "upload abc99999 refused" in it && "after 8 bytes" in it }, log.lines.toString())
            }
            assertEquals(emptyList(), t.leftovers())
            // Saving fails: a folder is where the model should go.
            val inTheWay = File("${t.dbPath}.house.glb").apply { mkdirs(); File(this, "x").writeText("x") }
            Logged().use { log ->
                val failed = client.upload(glb(), id = "abc77777")
                assertEquals(HttpStatusCode.InternalServerError, failed.status)
                assertEquals("abc77777", failed.json()["uploadId"]!!.jsonPrimitive.content)
                assertTrue(log.events.any { "upload abc77777 failed" in it.formattedMessage && it.throwableProxy != null }, log.lines.toString())
            }
            inTheWay.deleteRecursively()
            assertEquals(emptyList(), t.leftovers())
        }
    }
}

class ClientErrorTest {
    private suspend fun HttpClient.report(body: String) = post("/api/client-errors") {
        contentType(ContentType.Application.Json)
        header("User-Agent", "TestBrowser/1.0")
        setBody(body)
    }

    // BDD: Uncaught browser faults land in the service log
    @Test
    fun `a browser error is logged on one line`() = TestHeating().api { client ->
        Logged().use { log ->
            val body = """{"page":"/house?secret=abc#x","message":"boom\nforged line","stack":"at f (https://h.example/a.js?token=zzz:1:2)","appVersion":"v42"}"""
            assertEquals(HttpStatusCode.NoContent, client.report(body).status)
            val line = log.lines.single { "web error" in it }
            listOf("by service", "/house", "boom", "forged line", "a.js", "TestBrowser/1.0", "v42").forEach { assertTrue(it in line, "$it in $line") }
            listOf("\n", "secret=abc", "token=zzz").forEach { assertFalse(it in line, line) }
        }
    }

    // BDD: House faults name the stage reached
    @Test
    fun `a house fault logs its stage and upload`() = TestHeating().api { client ->
        Logged().use { log ->
            client.report("""{"page":"/house","message":"bad","stage":"drawing","uploadId":"abc12345","fileSize":123,"webgl":"WebGL2, max texture 4096"}""")
            val line = log.lines.single { "web error" in it }
            listOf("stage drawing", "upload abc12345", "123 bytes", "max texture 4096").forEach { assertTrue(it in line, "$it in $line") }
        }
    }

    // BDD: Error reports cannot flood the log
    @Test
    fun `reports are limited in rate and size and need sign in`() {
        val t = TestHeating()
        t.api { client ->
            Logged().use { log ->
                repeat(30) { assertEquals(HttpStatusCode.NoContent, client.report("""{"message":"m$it"}""").status) }
                assertEquals(HttpStatusCode.TooManyRequests, client.report("""{"message":"one too many"}""").status)
                assertFalse(log.lines.any { "one too many" in it })
                t.clock.advance(Duration.ofSeconds(61))
                assertEquals(HttpStatusCode.NoContent, client.report("""{"message":"big","stack":"${"y".repeat(20_000)}"}""").status)
                assertTrue(log.lines.last { "web error" in it }.length <= 8192)
                assertEquals(HttpStatusCode.PayloadTooLarge, client.report("""{"message":"${"z".repeat(70_000)}"}""").status)
            }
            assertEquals(HttpStatusCode.Unauthorized, anonymous.post("/api/client-errors") { setBody("""{"message":"x"}""") }.status)
        }
    }
}
