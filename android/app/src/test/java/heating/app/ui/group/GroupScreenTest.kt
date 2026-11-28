package heating.app.ui.group

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import heating.app.data.Control
import heating.app.data.Group
import heating.app.data.GroupControlRequest
import heating.app.data.HomeState
import heating.app.data.Mode
import heating.app.data.Room
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import kotlin.test.assertTrue

@RunWith(RobolectricTestRunner::class)
class GroupScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val actions = object : GroupActions {
        override fun control(groupId: String, request: GroupControlRequest) = Unit
        override fun cancelBoost(groupId: String) = Unit
        override fun update(groupId: String, name: String, rooms: List<String>) = Unit
        override fun delete(groupId: String) = Unit
    }

    private fun top(text: String) = compose.onNodeWithText(text).fetchSemanticsNode().positionInRoot.y

    // BDD: The Android group screen leads with an orange boost button
    @Test
    fun `the android group screen leads with an orange boost button`() {
        val room = Room("r1", "Bedroom 3", Control.GROUPED, Mode.MANUAL, 19.0, 20.0, false, emptyList(), emptyList(), emptyList(), false)
        val group = Group("g1", "Upstairs", listOf("r1"), 19.0, 20.0, "manual", false)
        compose.setContent {
            MaterialTheme { GroupScreen(group, HomeState(rooms = listOf(room), groups = listOf(group)), actions, {}, {}, PaddingValues()) }
        }
        assertTrue(top("Boost all") < top("Set every room to"))
        assertTrue(top("Boost all") < top("Set all to 20°"))
    }
}
