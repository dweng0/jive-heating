# BDD Status

Checked 565 scenario(s) across 164 test file(s).


## Feature: Service foundation

- [x] Health endpoint reports ok without a token
- [x] API rejects requests without a bearer token
- [x] API rejects requests with the wrong bearer token
- [x] API accepts requests with the correct bearer token
- [x] Service refuses to start without an API token
- [x] OpenAPI document is served

## Feature: Valve discovery

- [x] TRVZB valves are discovered from the bridge device list
- [x] New valves are unassigned
- [x] Valve state is ingested from its state topic
- [x] Partial state messages keep previously known fields
- [x] Valve goes offline
- [x] Valve removed from Zigbee2MQTT is dropped from its room

## Feature: Rooms

- [x] Create a room
- [x] Room names must be unique
- [x] Rename a room
- [x] Assign a valve to a room
- [x] A valve can only be in one room
- [x] Remove a valve from a room
- [x] Delete a room with valves
- [x] Newly assigned valve gets default settings
- [x] A valve reporting the wrong frost protection is put back to 7
- [x] Room list shows temperature, target, mode and heating

## Feature: Modes

- [x] Manual mode holds the target until changed
- [x] Off mode uses frost protection
- [x] Target outside the allowed range is rejected
- [x] Target is rounded to the nearest half degree
- [x] Knob turn in manual mode becomes the new manual target
- [x] Late reports of earlier commands are not knob turns
- [x] A report soon after a command is not a knob turn
- [x] A knob still turning when the service answers ends at its last position
- [x] A knob turned past the maximum sets the maximum
- [x] A valve switched off at its knob turns its zone off
- [x] A knob turned up on a valve whose zone is off turns it on in manual

## Feature: Schedule

- [x] New zones get the default schedule
- [x] Effective target follows the current block
- [x] Block change sends the new target to valves
- [x] A day may have at most six blocks
- [x] A day must start at midnight
- [x] Blocks must be in time order
- [x] Copy one day to other days
- [x] Schedule uses the configured time zone
- [x] Block inside the spring-forward gap starts when the clocks jump
- [x] Block in the repeated autumn hour applies once
- [x] Turning the valve knob overrides until the next schedule block

## Feature: Valve settings

- [x] Toggle open window detection
- [x] Toggle child lock
- [x] Toggle smart temperature control per room
- [x] Low battery is flagged

## Feature: Deployment

- [x] Docker image builds and runs the service
- [x] Example environment file documents every variable
- [x] Broker login comes from the environment
- [x] Broker connection is anonymous when no login is set
- [x] Service refuses a broker password without a username

## Feature: Grouped and independent control

- [x] Grouped room shows the average temperature of online valves
- [x] Grouped room ignores offline valves in its temperature
- [x] Grouped room sends one target to every valve
- [x] Switch grouped to independent copies settings to each valve
- [x] Switch independent to grouped requires a source valve
- [x] Switch independent to grouped takes the source valve's settings
- [x] Independent zones are controlled separately

## Feature: Heat demand

- [x] Zone calls for heat when below target
- [x] Zone stops calling for heat at target
- [x] Hysteresis stops chatter just below target
- [x] A valve reporting running state heat counts as demand
- [x] Offline valves never create demand
- [x] A zone whose valves cannot open does not call for heat
- [x] A late report of the old setpoint does not stop a zone heating
- [x] A valve that goes silent is treated as offline
- [x] A silent valve comes back when it reports again
- [x] Offline valves are reported to Uptime Kuma
- [x] Running state is polled every five minutes
- [x] Any calling zone turns heat demand on
- [x] Demand stays on for the minimum run time
- [x] Demand stays off for the minimum rest time
- [x] Demand is republished on startup
- [x] Heat demand is visible in the API

## Feature: Live updates

- [x] WebSocket requires the bearer token
- [x] Room change is pushed to connected clients
- [x] Valve temperature change is pushed
- [x] Heat demand change is pushed

## Feature: Boost

- [x] Boost a zone
- [x] Boost is mirrored to the valve's timer mode
- [x] Boost ends and the zone reverts
- [x] Cancel a boost early
- [x] Boost duration must be 30 to 180 minutes in 30-minute steps
- [x] Boost a zone that is off
- [x] Boost survives a service restart

## Feature: Holiday

- [x] Holiday sets every heating zone to the holiday temperature
- [x] Holiday leaves zones that are off alone
- [x] Holiday ends at the return time
- [x] Starting a holiday cancels active boosts
- [x] Boost is refused during a holiday
- [x] Holiday temperature defaults to 12
- [x] Holiday can start in the future

## Feature: Persistence and recovery

- [x] Rooms, zones and schedules survive a restart
- [x] Holiday survives a restart
- [x] Valves are resynced on startup
- [x] Boost that expired while down is cleared on startup

## Feature: Live MQTT integration

- [x] End to end against a real Mosquitto broker

## Feature: Whole house

- [x] Set every room to manual at one temperature
- [x] Put every room back on its schedule
- [x] Turn every room off
- [x] Boost every room
- [x] Cancel every boost
- [x] Independent rooms change every zone, and rooms without valves are left alone
- [x] Whole-house changes follow the same rules as one room

## Feature: Users and sign-in

- [x] Setup is required while there are no users
- [x] First admin is created with the service token
- [x] Setup is refused once a user exists
- [x] Setup is refused with the wrong service token
- [x] A user signs in and uses the API with their session token
- [x] Usernames are matched without regard to case
- [x] Wrong password and unknown user get the same answer
- [x] Sign-in is throttled after five failures for one username
- [x] The sign-in lock doubles with each further failure up to an hour
- [x] A successful sign-in clears the failure count
- [x] Sign-in is throttled per address across usernames
- [x] Passwords shorter than ten characters are refused
- [x] Passwords are never stored in plain text
- [x] A tampered or expired session token is rejected
- [x] The service token still works for scripts
- [x] Admin creates, lists and deletes users
- [x] Duplicate usernames are refused
- [x] Members cannot use admin endpoints
- [x] The last admin cannot be deleted or demoted
- [x] Admin resets a password and the user's sessions end
- [x] A user changes their own password
- [x] Sign out everywhere ends every session of that user

## Feature: Room access

- [x] A new member sees no rooms
- [x] An admin chooses the rooms a member can see
- [x] Room access refuses unknown rooms and admin users
- [x] A member controls the rooms they can see
- [x] A room a member cannot see answers as if it does not exist
- [x] Only admins see the whole house
- [x] Only admins create, rename, delete or fit out rooms
- [x] Making a member an admin gives them the whole house
- [x] New rooms are not given to members
- [x] Deleting a room takes it off every member's list
- [x] Members already signed up keep every room when room access arrives
- [x] Room access survives a restart
- [x] Members get history only for rooms they can see
- [x] Live updates only carry rooms a member can see
- [x] Notifications only tell members about rooms they can see
- [x] An admin ticks each member's rooms on the people screen
- [x] A member's app shows only their rooms

## Feature: Web app

- [x] Web sign-in sets an HttpOnly session cookie and returns no token
- [x] The session cookie authenticates reads
- [x] Changes made with the cookie need the web client header
- [x] Changing password on the web keeps that browser signed in
- [x] Web sign-out clears the cookie
- [x] A cookie WebSocket from another origin is refused
- [x] Signed-in people can download the Android app
- [x] The Android app is not served to strangers or when missing
- [x] The web app is served with a strict content security policy

## Feature: Installable web app

- [x] The web app can be installed to the home screen
- [x] The service worker is served from the root and never cached stale
- [x] An installed app with no connection says so
- [x] The service gives browsers its push key
- [x] A browser subscribes to notifications
- [x] Only real push services are accepted as subscriptions
- [x] Browsers get the same notifications as Android phones
- [x] Tapping a notification opens the room
- [x] Subscriptions the push service has dropped are forgotten
- [x] Account turns notifications on for this browser
- [x] iPhone Safari explains how to add the app to the home screen

## Feature: Groups

- [x] New groups hold the chosen rooms
- [x] Groups refuse duplicate names and unknown rooms
- [x] A room can be in more than one group
- [x] Rename a group and change its rooms
- [x] Deleting a group leaves its rooms alone
- [x] Deleting a room removes it from its groups
- [x] Groups list their average temperature, heating, mode and target
- [x] A group lights up only when every room in it heats
- [x] Group shows mixed when its rooms disagree
- [x] Groups set every member room to manual at one temperature
- [x] Turn a group off and back to schedule
- [x] Groups boost every member room and cancel together
- [x] The Android group screen leads with an orange boost button
- [x] Group changes follow the same rules as whole house
- [x] Groups survive a restart
- [x] Group change is pushed to connected clients

## Feature: Room sensors

- [x] Temperature sensors are discovered from the bridge device list
- [x] Sensor readings are ingested from its state topic
- [x] Unassigned sensors are listed the same way as unassigned valves
- [x] Sensors assigned to a room switch its valves to external
- [x] A sensor can only be in one room
- [x] Adding a second sensor to a room replaces the first
- [x] A room with a sensor shows the sensor's temperature
- [x] Heat demand uses the sensor's temperature
- [x] Independent rooms use the sensor for every zone
- [x] A sensor reading that moved is passed on to the room's valves
- [x] The sensor reading is re-sent to the valves every ten minutes
- [x] A valve added to a room with a sensor is switched to it
- [x] Unassigned valves return to their internal sensor
- [x] Removing the sensor from a room returns it to its valves
- [x] A silent sensor falls back to the valves
- [x] An offline sensor falls back to the valves
- [x] A sensor that reports again takes over again
- [x] A sensor's silence is timed from when Zigbee2MQTT last heard it
- [x] Sensors that leave Zigbee2MQTT are dropped from their room
- [x] Room sensors survive a restart and are resent to valves
- [x] Offline room sensors are reported to Uptime Kuma
- [x] Sensor temperature change is pushed to connected clients

## Feature: Boiler state

- [x] Boiler state reads heating while a zone calls for heat
- [x] Boiler is cycling while it finishes its minimum run
- [x] Boiler is resting while it waits out its minimum rest
- [x] Boiler is idle when nothing calls for heat
- [x] Boiler state changes are pushed to connected clients
- [x] Minimum run and rest times come from configuration

## Feature: Heating history

- [x] Room temperatures and targets are recorded every five minutes
- [x] Boiler states are recorded as they change
- [x] A boiler state left open by a restart ends when the service last recorded
- [x] History older than a year is deleted
- [x] History for the last 24 hours, 7 days or 30 days is served
- [x] The whole-house line is the median of the rooms
- [x] Unknown history ranges are refused
- [x] A failed history write does not stop the heating
- [x] History survives a restart

## Feature: Room history chart

- [x] A room's page shows its temperature and target over time

## Feature: App version

- [x] The account screen shows the app version

## Feature: Notifications

- [x] A phone registers for notifications
- [x] Someone turning the heating on notifies everyone else
- [x] A knob turn that turns the heating on notifies everyone
- [x] One action that starts several rooms sends one notification
- [x] Heating finished after a user action notifies everyone
- [x] Schedule heating sends no notifications
- [x] Each person can turn each notification off
- [x] Phones the push service no longer knows are forgotten
- [x] A failed notification does not stop the heating
- [x] The Android app asks to notify and has a switch for each notification

## Feature: Energy settings

- [x] Energy settings start with default prices
- [x] An admin changes the energy prices
- [x] Energy settings refuse impossible values
- [x] Only admins see or change energy settings
- [x] An admin edits prices in the app
- [x] Prices can follow the Bright tariff
- [x] Money is shown in the household's currency
- [x] An admin chooses the household's currency

## Feature: Boost settings

- [x] New installs boost to 22 by default
- [x] An admin's chosen boost temperature survives a restart
- [x] Impossible boost defaults are refused
- [x] Non-admins read the boost default but cannot change it
- [x] A boost without a target uses the household default
- [x] The apps start a boost at the household default
- [x] An admin sets the default boost temperature in the app

## Feature: Electricity meters

- [x] Electricity meters are discovered from the bridge device list
- [x] Meter readings are ingested from its state topic
- [x] New meters are listed as unassigned
- [x] An admin chooses the house electricity meter
- [x] The house meter is recorded every five minutes
- [x] The house meter's use is counted from its power
- [x] A meter that stops reporting is shown as stale, not as zero use
- [x] Unpairing the house meter clears it
- [x] New meters are offered in the app like new valves and sensors
- [x] The main meter is labelled as measuring the whole house
- [x] An admin ignores a device that needs no setting up
- [x] Ignored devices can be brought back

## Feature: Energy dashboard

- [x] The energy dashboard totals use and cost for a period
- [x] Changing a price recalculates past costs
- [x] Standing charges are shown on their own line
- [x] Days with gaps in history are marked incomplete
- [x] Gas-only totals when no meter is chosen
- [x] Only admins see the energy dashboard
- [x] The Energy tab shows energy use and cost

## Feature: Activity feed

- [x] A person changing a room is recorded with their name
- [x] Changing Off, Auto, boost or holiday is recorded
- [x] A change to a group or the whole house is one event
- [x] A knob turn is recorded with no actor
- [x] Schedule blocks starting and ending are recorded
- [x] The boiler going to heating says which rooms called for it
- [x] The boiler cycling down says which room reached its temperature
- [x] The boiler resting and restarting are explained
- [x] A valve or sensor losing contact is recorded once
- [x] Events with nothing new are not recorded
- [x] Rapid boiler changes collapse into one line
- [x] The feed is newest first and limited
- [x] Only the newest 500 events are kept
- [x] The feed survives a restart
- [x] New events are pushed to connected clients
- [x] Signed-out clients cannot read the feed
- [x] Members see only the rooms they can access
- [x] A failed activity write does not stop the heating
- [x] Schedules and automatic changes are never attributed to a person
- [x] The boiler chip opens the activity tray on the web app
- [x] Activity lines are worded in full on wide screens and briefly on phones
- [x] Long room names are shortened to fit on phones
- [x] The tray updates live while open
- [x] An empty feed says so
- [x] The feed unavailable does not hide the boiler state
- [x] The Android boiler chip opens the activity tray
- [x] The Android tray can be read with a screen reader

## Feature: Device monitoring

- [x] An admin monitors a plug
- [x] Monitored devices are recorded every five minutes
- [x] A plug whose energy total dips a little is not taken as reset
- [x] A plug whose energy total jumps up is not taken as use
- [x] The energy dashboard lists monitored devices without double counting
- [x] The Energy tab shows each monitored device

## Feature: Room energy

- [x] An admin puts a monitored plug in a room
- [x] Only plugs in no room are listed on the Rooms screen
- [x] An admin stops monitoring a plug from the Rooms screen
- [x] A room's energy is the sum of its plugs
- [x] Moving a plug does not move its past use
- [x] The energy dashboard shows everything else
- [x] A room with an incomplete plug reading is marked incomplete
- [x] A plug that leaves Zigbee2MQTT is no longer monitored
- [x] Removing a room or a plug leaves no stray room use
- [x] The Energy tab shows each room's electricity
- [x] A plug is put in a room from the room's settings
- [x] A plug is put in a room straight after monitoring it
- [x] A plug that is offline now says so
- [x] A plug that comes back catches up on its use
- [x] A plug whose energy total stops going up is flagged
- [x] A room's electricity is charted over time
- [x] A plug losing contact is in the activity feed

## Feature: Live power

- [x] The house power streams live
- [x] The live power channel needs energy access
- [x] A stale house reading is not shown as live
- [x] The dial moves smoothly
- [x] The dial colours follow the household's own use
- [x] Room cards show live and daily use
- [x] Everything else is the unattributed remainder
- [x] Energy has its own tab
- [x] The dial's scale fits the household's biggest appliances
- [x] The dial colours come only from recorded power

## Feature: Valves that miss commands

- [x] A setpoint the valve did not take is sent again
- [x] A valve told to turn off that keeps heating is told again
- [x] A knob turn is not mistaken for a lost command
- [x] A setpoint is sent again until the valve reports the right one
- [x] A valve reporting the previous boost's temperature during a boost is not a knob turn
- [x] A valve that is offline is not sent commands again
- [x] A room sensor reading is passed to the valves only when it matters
- [x] A valve that keeps missing commands is flagged in the feed
- [x] A valve that takes the command again is marked responding

## Feature: Boiler override

- [x] An admin turns the boiler off
- [x] Nothing heats while the boiler is off
- [x] The override survives a restart
- [x] An admin turns the boiler back on
- [x] Only admins can turn the boiler off or on
- [x] The feed and the notifications tell everyone
- [x] Each person can switch the boiler notification off
- [x] The apps show that the boiler is forced off

## Feature: Room energy dashboard

- [x] A plug's average power is recorded every five minutes
- [x] A room's use is read over time
- [x] A room's use is read further back
- [x] Missing readings are not shown as no use
- [x] Everything else is read over time
- [x] A room card opens the room's energy dashboard
- [x] The room dashboard leads with what it is using and costing
- [x] The room dashboard charts each plug in a carousel
- [x] A chart scrolls back through time
- [x] A chart says what it shows at any point
- [x] A chart with nothing to draw says so
- [x] A table compares the plugs in the room
- [x] The table says when a plug's figures cannot be trusted
- [x] A plug moved out of the room still adds up
- [x] A room with no plugs left has nothing to chart
- [x] The room dashboard says it only counts what is measured
- [x] Everything else has its own dashboard
- [x] Android dashboards pass being driven end to end

## Feature: Energy areas

- [x] An admin creates an energy area
- [x] An energy area stays out of heating
- [x] A clamp measures a whole area
- [x] A whole-area meter is recorded from its power
- [x] A plug is put in an energy area
- [x] An area with no clamp is the sum of its plugs
- [x] An area's plugs are part of its clamp's figure
- [x] Everything else counts an area once
- [x] The Energy tab shows areas below the rooms
- [x] An area card opens its energy dashboard
- [x] Lights are not split across rooms
- [x] Two areas that share a circuit say so
- [x] A clamp with no reading leaves the area incomplete
- [x] A clamp that leaves Zigbee2MQTT leaves its area
- [x] Deleting an area keeps what was recorded

## Feature: Two-clamp meters

- [x] A two-clamp meter is discovered as two meters
- [x] Each clamp's readings come from the device's state
- [x] A clamp fitted the wrong way round is still counted as use
- [x] Each clamp does its own job
- [x] Both clamps go offline or leave together

## Feature: Energy management

- [x] Admins have an energy management page
- [x] An admin names a meter
- [x] An admin corrects a meter that reads too low or too high
- [x] A corrected reading flows into use, cost and "Everything else"
- [x] An admin changes or removes the main meter from the page
- [x] An admin sets up areas from the page
- [x] A meter is given a new job in one step
- [x] A meter's new job does not rewrite what it recorded
- [x] An admin stops monitoring a device

## Feature: Daily energy target

- [x] An admin sets a daily target
- [x] Today's dashboard says whether we are on target
- [x] No target or no house meter means no target figures
- [x] Missing readings are said, not guessed
- [x] Days in a week or month are compared with the target
- [x] The Energy tab shows the delta for today

## Feature: Who is signed in

- [x] A sign-in starts a session the admin can see
- [x] Each person shows whether they are active
- [x] Last seen is kept without writing on every request
- [x] Signing out ends only that session
- [x] An admin signs a device out
- [x] Ended sessions are listed until they are old
- [x] Signing in and out is in the activity feed
- [x] The People page shows who is signed in

## Feature: Energy access

- [x] An admin gives a member energy access
- [x] Energy access lets a member read the Energy tab and nothing more
- [x] The Energy tab shows for people with energy access

## Feature: Energy dials

- [x] The house dial shows the whole house now
- [x] The second dial follows the busiest room or area
- [x] The second dial does not flicker between close rooms
- [x] The fuel gauge drains towards the daily target
- [x] Today's peak is the highest five-minute power since midnight
- [x] Today's peak says what was using the power
- [x] The trip counter ticks up with the house's use
- [x] Energy totals say which household day they are for
- [x] The usage counter starts again at the household's midnight
- [x] The dashboard reloads its day figures at the household's midnight
- [x] The odometer totals the day, week, month or year
- [x] The usage counter shows the day, week, month or year
- [x] Today is compared with yesterday at the same time

## Feature: Energy history chart

- [x] The house's use over a day, week, month or year
- [x] The chart can be dragged back in time
- [x] The chart says what each point used and cost

## Feature: Energy flow

- [x] Where the house's energy went
- [x] Heating's gas is split between the rooms that called for it
- [x] The Energy tab shows where the energy went

## Feature: Gas meter

- [x] Gas readings are fetched from the smart meter
- [x] The dashboard's gas is the meter's where it has reported
- [x] The Energy tab says where gas comes from
- [x] The car dashboard shows the gas meter's latest day
- [x] A day of gas, half-hour by half-hour
- [x] The boiler's average burn rate from the meter
- [x] The gas estimate uses the boiler's burn rate from the meter

## Feature: Area notifications

- [x] An admin sets up a notification for an area
- [x] An area still using power after the hours notifies
- [x] An admin sets up an area notification in the app

## Feature: Connection setup

- [x] A new install with no broker asks for connection setup
- [x] An existing install is filled in from the environment
- [x] An admin tests a broker before saving it
- [x] A broker test explains why it failed
- [x] Saving a broker reconnects without a restart
- [x] Broker passwords are never sent back
- [x] Zigbee2MQTT is found on the broker
- [x] Zigbee2MQTT is not found on the broker
- [x] Setup ends with a test notification
- [x] The broker connection drops after setup

## Feature: Event log

- [x] Every message on the broker is logged
- [x] Event logging keeps up with a busy broker
- [x] Old events are cleared out
- [x] Topics can be left out of the event log
- [x] Events are searched through the API

## Feature: Event explorer

- [x] An admin opens the event explorer
- [x] Events are filtered with chips
- [x] Events are sorted and paged
- [x] An event's payload is shown in full
- [x] Topics are browsed as a tree

## Feature: Notification rules

- [x] An admin creates a rule
- [x] A rule fires when a message changes to match
- [x] An "is" rule fires on every matching message
- [x] A wildcard rule tracks each topic on its own
- [x] The message fills in from the event
- [x] Quiet hours hold back a rule
- [x] A noisy rule is held back
- [x] A payload that is not JSON can still match
- [x] An admin tests a rule against recent events
- [x] A rule's history shows what it did

## Feature: Rule builder

- [x] A rule is built from an event
- [x] Conditions are mapped from the payload's fields
- [x] The topic is widened to similar devices
- [x] Rules are suggested for a Zigbee2MQTT device
- [x] Rules are managed in the app

## Feature: Notification deliveries

- [x] A notification is queued then delivered
- [x] A failed delivery is retried with backoff
- [x] A delivery that keeps failing goes to failed deliveries
- [x] Deliveries are searched in the app

## Feature: Live view

- [x] Live power carries the flows between sources and the home
- [x] Solar serves the home first, then the battery, then the grid
- [x] The battery charges from the grid overnight
- [x] Before the inverter is connected only the grid shows
- [x] Stopped readings fade the flows
- [x] The Live tab shows the house with its flows
- [x] The Android Live tab keeps its connection when the app comes back
- [x] Readings ease instead of jumping
- [x] The Live tab says where the home's power came from
- [x] Effects can be turned down on a slow phone
- [x] Live shows the league table full width under the picture
- [x] The diagram draws the flows as glowing lines
- [x] The league table's counters tick on like odometers
- [x] House and Diagram are switched at the top
- [x] The 3D house sits on the app's background in a rounded frame

## Feature: App updates

- [x] The service says which app version it holds
- [x] The app offers a newer version
- [x] Updating downloads and installs the new version
- [x] An interrupted update download carries on where it stopped
- [x] The update banner sits below the status bar
- [x] Release builds are signed with the stable key

## Feature: Live weather

- [x] The service asks the weather source every five minutes
- [x] A reading becomes the look the Live picture draws
- [x] Home Assistant is the first weather source
- [x] Live power carries the weather
- [x] A failing weather source does not stop live power
- [x] The Live picture shows the weather

## Feature: Live league table

- [x] Live power carries every meter's watts
- [x] A meter with a job shows even when its device was ignored
- [x] Live power carries each meter's use today
- [x] League table ranks items by their live watts
- [x] League rows swap places as readings arrive
- [x] Toggling the league table to Rooms ranks places instead of items
- [x] League row for a meter with no job opens its settings
- [x] League table greys out when readings stop
- [x] Energy used over a past period is ranked by kWh
- [x] League table looks back over a past period

## Feature: Vacuum source

- [ ] UNCOVERED: Without a vacuum source nothing about the vacuum appears
- [ ] UNCOVERED: The service reports the vacuum's state
- [ ] UNCOVERED: A change of vacuum state reaches open apps
- [ ] UNCOVERED: The service polls the vacuum without being asked by the request path
- [ ] UNCOVERED: A failing vacuum source does not stop the heating
- [ ] UNCOVERED: A vacuum error is shown in words

## Feature: Home Assistant vacuum source

- [ ] UNCOVERED: Home Assistant is the first vacuum source
- [ ] UNCOVERED: A missing vacuum setting stops the service starting
- [ ] UNCOVERED: The vacuum's rooms come from Home Assistant
- [ ] UNCOVERED: Cleaning rooms goes through Home Assistant
- [ ] UNCOVERED: The vacuum's map picture is fetched through the service

## Feature: Vacuum rooms

- [ ] UNCOVERED: An admin links a vacuum room to a heating room
- [ ] UNCOVERED: Vacuum areas combine into a single heating room
- [ ] UNCOVERED: Matching names are suggested, not linked
- [ ] UNCOVERED: A vacuum room that disappears loses its link

## Feature: Vacuum control

- [ ] UNCOVERED: Clean a room from its page
- [ ] UNCOVERED: Clean several rooms at once
- [ ] UNCOVERED: Clean a group of rooms
- [ ] UNCOVERED: Pause, resume and send home
- [ ] UNCOVERED: Vacuum mid-job turns down another job
- [ ] UNCOVERED: An offline vacuum takes no commands
- [ ] UNCOVERED: A command that fails says so

## Feature: Vacuum access

- [ ] UNCOVERED: A member cleans only rooms they can change
- [ ] UNCOVERED: A member may stop only a clean of their own rooms
- [ ] UNCOVERED: The map needs permission
- [ ] UNCOVERED: Vacuum actions appear in the activity feed

## Feature: Vacuum schedule

- [ ] UNCOVERED: A scheduled clean starts on time
- [ ] UNCOVERED: A scheduled clean that cannot start is skipped
- [ ] UNCOVERED: Holiday stops scheduled cleans

## Feature: Vacuum notifications

- [ ] UNCOVERED: A stuck vacuum notifies once
- [ ] UNCOVERED: A finished clean can notify

## Feature: Vacuum screens

- [ ] UNCOVERED: A vacuum card shows what it is doing
- [ ] UNCOVERED: The map is shown and kept fresh while cleaning
- [ ] UNCOVERED: The Live view shows the vacuum working

## Feature: House page

- [x] The House page shows the generic house until a model is uploaded
- [x] House picture is kept to admins
- [x] Missing WebGL shows an explanation on House

## Feature: House model upload

- [x] An admin uploads a GLB house model
- [x] A file that is not a self-contained GLB is refused
- [x] A house model over the size limit is refused
- [x] House model changes are refused for members
- [x] An uploaded model that cannot be drawn can be undone
- [x] Removing the house model brings back the generic house

## Feature: House grass and pebbles

- [x] A surface named for grass grows blades
- [x] Nothing grows through things standing on a surface
- [x] A surface named for pebbles is strewn with stones
- [x] An uploaded model gets the same garden effects as the generic house
- [x] A model without named surfaces gets no garden effects
- [x] Grass and pebbles are lighter on phones and can be turned off

## Feature: House upload logging

- [x] Each house model upload is logged from start to finish
- [x] A refused or broken upload says why in the log

## Feature: Web error reports

- [x] Uncaught browser faults land in the service log
- [x] House faults name the stage reached
- [x] Error reports cannot flood the log
- [x] Undeliverable fault reports are dropped silently

---
**531/565 scenarios covered.**

34 scenario(s) need tests:
- Without a vacuum source nothing about the vacuum appears
- The service reports the vacuum's state
- A change of vacuum state reaches open apps
- The service polls the vacuum without being asked by the request path
- A failing vacuum source does not stop the heating
- A vacuum error is shown in words
- Home Assistant is the first vacuum source
- A missing vacuum setting stops the service starting
- The vacuum's rooms come from Home Assistant
- Cleaning rooms goes through Home Assistant
- The vacuum's map picture is fetched through the service
- An admin links a vacuum room to a heating room
- Vacuum areas combine into a single heating room
- Matching names are suggested, not linked
- A vacuum room that disappears loses its link
- Clean a room from its page
- Clean several rooms at once
- Clean a group of rooms
- Pause, resume and send home
- Vacuum mid-job turns down another job
- An offline vacuum takes no commands
- A command that fails says so
- A member cleans only rooms they can change
- A member may stop only a clean of their own rooms
- The map needs permission
- Vacuum actions appear in the activity feed
- A scheduled clean starts on time
- A scheduled clean that cannot start is skipped
- Holiday stops scheduled cleans
- A stuck vacuum notifies once
- A finished clean can notify
- A vacuum card shows what it is doing
- The map is shown and kept fresh while cleaning
- The Live view shows the vacuum working
