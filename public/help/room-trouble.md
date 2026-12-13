---
title: Reloads, closed tabs and trouble in a room
group: why
summary: What happens to a room when its host reloads or closes the tab, and how to get back.
keywords: reload, closed tab, back to your room, host leaves, new host, reconnecting, room ended, another tab, signed out
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/social.md#reloads-and-closed-tabs
related: rooms, hosting, watching, drawing-together
order: 20
---
## Reloading

- **Watching**: a reload joins the room again (an unlisted room asks for its password again).
- **Drawing**: you come back as an artist with the art as it is now. Drawing is paused until it has come: "Syncing canvas from the host. Drawing is paused…".
- **Hosting**: a reload comes back to the same room, address and view. Watchers see it reconnecting meanwhile.

## Closing the host's tab

Closing it for good ends the room within about a minute, unless you come back or someone is drawing with you: then an artist takes over and everyone sees "{old} left the room. {name} is now the host." Signing out while you host does the same. If the room ended while the page was away: "Your room closed while you were away." and your art stays.

**Back to your room** (on the room's card, or in a line at the top of the lobby) reopens it from a new tab, in the same browser and account, for that minute. It replaces your open art, which stays in the browser's own list.

## When the host changes

**Make host** hands the room to an artist you choose. Everyone keeps their undo. When the host leaves, the room's art is preserved but undo history resets.

## When it doesn't seem to work

- "This room is open in another tab": a copy of the hosting tab took the room.
- **The host ended the room** or **This room isn't available**: you're back in the lobby.
- "The room's art couldn't be opened.": you're back to watching, and the host can ask again.
- **Reconnecting…** is a dropped connection: the rooms stay until it's back.
