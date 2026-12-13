---
title: Reloads, closed tabs and trouble in a room
group: why
summary: What happens to a room when its host reloads or closes the tab, and how to get back.
keywords: reload, closed tab, back to your room, host leaves, new host, reconnecting, room ended, another tab, signed out
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/social.md#reloads-and-closed-tabs
related: rooms, hosting, watching, drawing-together
order: 20
---
Reloading or closing a tab in a [room](help:rooms) works differently for each role.

## Reloading or closing the tab

Watchers rejoin after a reload, though unlisted rooms ask for the password again. Co-artists return with the live canvas after "Syncing canvas from the host. Drawing is paused…". A [host](help:hosting) keeps the same room, link, and view while watchers wait.

Closing the host's tab ends the room after about a minute unless you return or an artist takes over ("Alex left the room. Sam is now the host."). Signing out acts the same. If the room ends first, you see "Your room closed while you were away." and keep your art. During that minute, **Back to your room** in the [lobby](help:lobby) opens it in a new tab in that same browser and account, keeping your tab's old art in [autosave](help:opening).

## Handing off host controls

**Make host** passes hosting to an artist you pick, and everyone keeps their [undo](help:undo) steps. When a host drops and someone takes over, the canvas stays safe, while undo history clears.

## When it doesn't seem to work

- "This room is open in another tab" means a second hosting tab took over the room.
- **The host ended the room** or **This room isn't available** returns you to the lobby.
- "The room's art couldn't be opened." returns you to [watching](help:watching), and the host can invite you again.
- **Reconnecting…** means your connection dropped; room cards wait dimmed until it's back.
