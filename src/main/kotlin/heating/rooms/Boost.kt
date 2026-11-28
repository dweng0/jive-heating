package heating.rooms

import kotlinx.serialization.Serializable

/** A temporary boost: heat to [target] until [endsAt] (ISO-8601 date-time with offset). */
@Serializable
data class Boost(
    val target: Double,
    val endsAt: String,
    /** Earlier boosts' temperatures a valve may wrongly report while this one runs; not knob turns. */
    val stale: Set<Double> = emptySet(),
)
