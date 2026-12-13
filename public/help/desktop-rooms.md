---
title: Rooms in the desktop app
group: more
summary: Host a room on your computer, join one by its address, and what changes without a server.
keywords: desktop, room, address, port, host, join, tailscale, password, let in, turn away, changing hosts, host goes away, no block, not encrypted
doc: https://github.com/jejacks0n/phosphor/blob/main/docs/desktop.md#hosting
related: desktop-app, rooms, chat, drawing-together
order: 31
---
In the [desktop app](help:desktop-app), rooms run on your own machine by network address with no lobby or accounts. Enter **Your name** first so **Join** and **Start a room** unlock.

## Hosting and joining

**Start a room** opens **Set up your room** with **Room name**, **Welcome message**, **Password (optional)**, **Max watchers**, and **Port** (**31337** first, picking the next free port if taken). Open {{gear}} **Settings and stats** in chat to copy share links with {{copy}}. Share the first address on a local network, **Tailscale** for Tailscale, or your public IP after port forwarding.

To join, type the host's **Address** (such as `192.168.1.20:31337`, skipping the port for **31337**) and click **Join**, plus a **Password** if set. The host sees "Sam wants to join" and clicks **Let in** or **Turn away** while you wait.

## Privacy, host handoffs, and moderation

Direct links aren't encrypted and show both IP addresses, though Tailscale encrypts its traffic. **Make host** and quitting work like [drawing together](help:drawing-together) when another artist is reachable. If a host sleeps or drops offline, everyone waits about a minute before seeing "The host went away. You can try joining again later."

Because anyone can change names at will, desktop rooms skip blocks and reports. Use **Remove** to kick someone and drop approval, or **Turn away** at the door.

## When it doesn't seem to work

- "The room couldn't start on this computer. Try another port." means pick another port.
- "No Phosphor room answered at that address. Check it, and that the host's room is open."
- On macOS, click **Allow** for local network and incoming connections.
