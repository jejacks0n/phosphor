---
title: Rooms in the desktop app
group: more
summary: Host a room on your computer, join one by its address, and what changes without a server.
keywords: desktop, room, address, port, host, join, tailscale, password, let in, turn away, changing hosts, host goes away, no block, not encrypted
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/desktop.md#hosting
related: desktop-app, rooms, chat, drawing-together
order: 31
---
In the desktop app a room is hosted on your own computer and reached by its address, with no lobby or accounts. Under **Your name**, pick the name others see: **Join** and **Start a room** wait for one.

## Hosting

**Start a room** opens **Set up your room**: **Room name**, **Welcome message**, **Password (optional)**, **Max watchers** and **Port** (**31337** to begin with; the next free one is used if it's taken). **Settings and stats**, the gear in the chat panel, lists the addresses others can join at, each with a copy button. On the same network, give the first one; on Tailscale, the one marked **Tailscale**; over the internet, your router's public address after forwarding the port.

## Joining

Under **Join a room**, type the host's **Address** (for example `192.168.1.20:31337`; leave the port off for 31337) and press **Join**. The host sees "{name} wants to join" with **Let in** or **Turn away**; you wait meanwhile. A password room adds a **Password** field.

## Not encrypted

What goes between the computers isn't encrypted, and each side sees the other's IP address. Tailscale encrypts what goes over it.

## Hosts changing, and going away

**Make host** works as in [drawing together](help:drawing-together), for an artist whose app the host's app could reach. Quitting while hosting hands the room to such an artist. If the host's computer sleeps or loses its network, everyone waits about a minute: if it doesn't answer, "The host went away. You can try joining again later."

## No Block and no reports

Anyone can make a new name in a moment, so blocking would stop no one. **Remove** takes someone out and forgets that you let them in, and you can **Turn away**. There's nothing to report to.

## When it doesn't seem to work

- "The room couldn't start on this computer. Try another port."
- "No Phosphor room answered at that address. Check it, and that the host's room is open."
- On macOS, **Allow** the local network and incoming connection questions.
