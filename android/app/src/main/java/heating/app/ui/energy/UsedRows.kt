package heating.app.ui.energy

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import heating.app.data.EnergyUsed
import heating.app.data.UsedRow
import kotlinx.coroutines.delay
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.roundToInt

/** How far back the league table looks; [query] null is the live table. */
enum class LeagueRange(val query: String?, val label: String, val title: String) {
    NOW(null, "Now", "Using power now"),
    DAY("24h", "24 h", "Used in the past 24 hours"),
    THREE_DAYS("3d", "3 days", "Used in the past 3 days"),
    WEEK("7d", "Week", "Used in the past week"),
    MONTH("30d", "Month", "Used in the past month"),
    YEAR("1y", "Year", "Used in the past year"),
}

/** Use is recorded every five minutes; there is no point asking more often. */
private const val REFRESH_MS = 5 * 60_000L
/** Shorter gaps than this are not worth a warning. */
private const val MISSING_TOLERANCE_MIN = 15

/** Two decimals for small figures, so a fridge's day is not rounded to "0.0 kWh". */
fun usedKwh(kwh: Double): String = if (kwh < 10) String.format(Locale.UK, "%.2f kWh", kwh) else formatKwh(kwh)

private fun recordsDay(at: String) = OffsetDateTime.parse(at).format(DateTimeFormatter.ofPattern("d MMMM", Locale.UK))

/** The league table over a past period: each row's kWh, cost and share of the house, biggest first. */
@Composable
fun UsedRows(range: String, view: LeagueView, load: suspend (String) -> EnergyUsed) {
    var used by remember(range) { mutableStateOf<EnergyUsed?>(null) }
    var failed by remember(range) { mutableStateOf(false) }
    // Fetched when chosen and again every five minutes. A failed refresh keeps the figures already shown.
    LaunchedEffect(range) {
        while (true) {
            runCatching { load(range) }
                .onSuccess { used = it; failed = false }
                .onFailure { if (it is kotlinx.coroutines.CancellationException) throw it else failed = true }
            delay(REFRESH_MS)
        }
    }
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val small = MaterialTheme.typography.bodySmall
    val shown = used
    if (shown == null) {
        Text(if (failed) "Couldn't load the use" else "Loading…", Modifier.padding(vertical = 8.dp), style = MaterialTheme.typography.bodyMedium, color = muted)
        return
    }
    shown.houseKwh?.let { Text("The house used ${usedKwh(it)}, ${formatCost(shown.cost, shown.currency)}", style = small, color = muted) }
    shown.recordsFrom?.let { Text("Records start ${recordsDay(it)}", style = small, color = muted) }
    if (shown.missingMinutes > MISSING_TOLERANCE_MIN) Text("Some readings are missing, so figures may be low", style = small, color = muted)
    val rows = if (view == LeagueView.ROOMS) shown.rooms else shown.items
    if (rows.isEmpty()) Text("Nothing recorded in this period", Modifier.padding(vertical = 8.dp), style = MaterialTheme.typography.bodyMedium, color = muted)
    rows.forEach { UsedRowView(it, shown.currency) }
}

@Composable
private fun UsedRowView(row: UsedRow, currency: String) {
    val muted = MaterialTheme.colorScheme.onSurfaceVariant
    val barColor = if (row.rest) MaterialTheme.colorScheme.onSurface.copy(alpha = 0.12f) else MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)
    val share = (row.share ?: 0.0).toFloat().coerceIn(0f, 1f)
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(6.dp)).drawBehind { drawRect(barColor, size = Size(size.width * share, size.height)) }
            .testTag("used-row").padding(horizontal = 12.dp, vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(Modifier.weight(1f)) {
            Text(
                row.name, fontWeight = FontWeight.Medium, maxLines = 1, overflow = TextOverflow.Ellipsis,
                color = if (row.rest) muted else MaterialTheme.colorScheme.onSurface,
            )
            row.where?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = muted, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        }
        Column(Modifier.padding(start = 8.dp), horizontalAlignment = Alignment.End) {
            Text(usedKwh(row.kwh))
            Text(formatCost(row.cost, currency), style = MaterialTheme.typography.bodySmall, color = muted)
        }
        Text(
            row.share?.let { "${(it * 100).roundToInt()}%" } ?: "",
            Modifier.width(44.dp), textAlign = TextAlign.End, style = MaterialTheme.typography.bodySmall, color = muted,
        )
    }
}
