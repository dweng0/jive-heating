package heating.app.data

import kotlinx.serialization.Serializable

/** openapi: UsedRow. [cost] is in minor units at today's price; [rest] marks "Everything else". */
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

/** openapi: EnergyUsed. What used the electricity over a past period, by item and by place, biggest first. */
@Serializable
data class EnergyUsed(
    val range: String,
    val from: String,
    val to: String,
    val recordsFrom: String? = null,
    val missingMinutes: Int = 0,
    val currency: String = "GBP",
    val houseKwh: Double? = null,
    val cost: Double? = null,
    val items: List<UsedRow> = emptyList(),
    val rooms: List<UsedRow> = emptyList(),
)
