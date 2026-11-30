# Robot vacuum: notes

The scenarios are in `BDD.md`, in the "Vacuum ..." and "Home Assistant vacuum source" features. None are built yet.

## Before building

- **Check the vacuum is discovered.** [home-assistant/core#193425](https://github.com/home-assistant/core/issues/193425)
  (open on 2026-11-30) reports a Qrevo Edge 2 where sign-in works but no devices are found. Adding the vacuum to
  Home Assistant's Roborock integration is the quickest check.
- **Pick the first source.** The scenarios are written against a small contract (`VacuumSource`), so only
  "Feature: Home Assistant vacuum source" depends on the choice. A python-roborock sidecar over MQTT would replace
  that one feature.
- **Check what Home Assistant really returns.** Entity names, attributes and the replies from the Roborock actions
  below are not yet checked against a real vacuum. Record real replies and correct the scenarios before writing fakes.
- **API contract.** New routes need additions to `src/main/resources/openapi.json`.
- **README.** It says "No cloud account". The vacuum needs a Roborock account and its cloud for maps, so say that it
  is optional.

## Open questions

- Should members be able to start a clean, or only admins? Drafted as: members may clean the rooms they can see.
- Who may see the map? It shows the whole floor plan. Drafted as: admins, and members an admin allows.
- Should the vacuum ever start by itself (schedule, everyone out)? Drafted as: a schedule only, no presence.
- More than one vacuum or floor map? Drafted as: one of each.

## Later ideas (no scenarios yet)

- Tap a room or draw a zone on the map; needs parsed map data, not just the picture
- Show the vacuum's real position on the Live view; position is fetched through the cloud and can be rate limited
- Consumables (brushes, filter) with reminders
- Suction and mop settings per room
- Clean when everyone is out
- A python-roborock sidecar source over MQTT, with no Home Assistant
