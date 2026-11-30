package heating.energy

import heating.heatingJson
import heating.testing.MutableClock
import heating.testing.TestHeating
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.double
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.time.Duration
import java.time.Instant
import kotlin.test.Test
import kotlin.test.assertEquals

/** What used the electricity over a past period: GET /api/energy/used. */
class EnergyUsedTest {
    private val noon = Instant.parse("2026-11-11T12:00:00Z")

    private fun used(t: TestHeating, range: String, status: HttpStatusCode = HttpStatusCode.OK): JsonObject? {
        var result: JsonObject? = null
        t.api { client ->
            val response = client.get("/api/energy/used?range=$range")
            assertEquals(status, response.status, response.bodyAsText())
            if (status == HttpStatusCode.OK) result = heatingJson.parseToJsonElement(response.bodyAsText()).jsonObject
        }
        return result
    }

    private fun JsonObject.rows(view: String) = this[view]!!.jsonArray.map { it.jsonObject }
    private fun JsonObject.text(key: String) = this[key]!!.jsonPrimitive.content
    private fun JsonObject.number(key: String) = this[key]!!.jsonPrimitive.double
    private fun JsonObject.summary(view: String) = rows(view).map { it.text("name") to it.number("kwh") }

    // BDD: Energy used over a past period is ranked by kWh
    @Test
    fun `energy used over a past period is ranked by kWh`() {
        val t = TestHeating(clock = MutableClock(noon))
        t.discover(meters = listOf("Main Clamp", "Shower Clamp", "Kettle Plug", "Towel Plug", "Garage Clamp"))
        var kitchen = ""
        t.api { client ->
            kitchen = heatingJson.parseToJsonElement(client.post("/api/rooms") {
                contentType(ContentType.Application.Json); setBody("""{"name":"Kitchen"}""")
            }.bodyAsText()).jsonObject["id"]!!.jsonPrimitive.content
            assertEquals(HttpStatusCode.OK, client.put("/api/meters/Main Clamp/house").status)
            client.post("/api/energy/areas") { contentType(ContentType.Application.Json); setBody("""{"name":"Bathroom"}""") }
            suspend fun job(meter: String, body: String) =
                assertEquals(HttpStatusCode.OK, client.put("/api/meters/$meter/job") { contentType(ContentType.Application.Json); setBody(body) }.status, meter)
            job("Kettle Plug", """{"job":"monitored","room":"$kitchen"}""")
            job("Towel Plug", """{"job":"monitored","area":"bathroom"}""")
            job("Shower Clamp", """{"job":"area","area":"bathroom"}""")
            assertEquals(HttpStatusCode.OK, client.put("/api/meters/Shower Clamp/label") { contentType(ContentType.Application.Json); setBody("""{"label":"Shower"}""") }.status)
            assertEquals(HttpStatusCode.OK, client.put("/api/settings/energy") { contentType(ContentType.Application.Json); setBody("""{"electricityPencePerKwh":25.0}""") }.status)
        }
        fun record(at: Instant, house: Double, shower: Double, kettle: Double, towel: Double) {
            t.app.energyHistory.add(MeterSample(at, "Main Clamp", 1.0, house))
            t.app.energyHistory.addArea(MeterSample(at, "Shower Clamp", 1.0, shower, "bathroom"))
            t.app.energyHistory.addDevice(MeterSample(at, "Kettle Plug", 1.0, kettle, kitchen))
            t.app.energyHistory.addDevice(MeterSample(at, "Towel Plug", 1.0, towel, area = "bathroom"))
        }
        record(noon.minus(Duration.ofHours(30)), 50.0, 20.0, 5.0, 2.0)
        record(noon.minus(Duration.ofHours(2)), 6.0, 3.0, 1.5, 0.5)
        record(noon.minus(Duration.ofHours(1)), 4.0, 1.0, 0.5, 0.5)

        val day = used(t, "24h")!!
        assertEquals(10.0, day.number("houseKwh"), 1e-6)
        assertEquals(250.0, day.number("cost"), 1e-6)
        assertEquals("GBP", day.text("currency"))
        assertEquals(listOf("Shower" to 4.0, "Kettle Plug" to 2.0, "Towel Plug" to 1.0, "Everything else" to 4.0), day.summary("items"))
        val shower = day.rows("items").first()
        assertEquals(100.0, shower.number("cost"), 1e-6)
        assertEquals(0.4, shower.number("share"), 1e-6)
        assertEquals("Bathroom", shower.text("where"))
        assertEquals(listOf("Bathroom" to 4.0, "Kitchen" to 2.0, "Everything else" to 4.0), day.summary("rooms"))
        // The records start 30 hours ago: after the start of 3 days, before the start of 24 hours.
        assertEquals(JsonNull, day["recordsFrom"] ?: JsonNull)
        val three = used(t, "3d")!!
        assertEquals(60.0, three.number("houseKwh"), 1e-6)
        assertEquals(Instant.parse("2026-11-10T06:00:00Z"), java.time.OffsetDateTime.parse(three.text("recordsFrom")).toInstant())
        // Two samples, each vouching for five minutes, and the gap since the last up to now.
        assert(day["missingMinutes"]!!.jsonPrimitive.int > 0)
        listOf("7d", "30d", "1y").forEach { used(t, it) }
        used(t, "2d", HttpStatusCode.BadRequest)
    }
}
