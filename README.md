# WebRTC File Transfer

Simple peer-to-peer file transfer between two devices (for example, laptop and phone) using WebRTC data channels with Socket.IO signaling.

## Tech
- Frontend: HTML + browser WebRTC API
- Signaling server: Node.js + Express + Socket.IO

## Quick Start
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start server:
   ```bash
   npm run dev
   ```
3. Open app:
   - Laptop: `http://localhost:3000`
   - Phone: `http://<YOUR_LAPTOP_IP>:3000` (same Wi-Fi)

## How To Use
1. On one device, click **Sender (Laptop)**.
2. On the other device, click **Receiver (Phone)**.
3. On sender, choose a file and click **Send File**.
4. Receiver automatically downloads when transfer completes.

## Notes
- Works best when both devices are on the same local network.
- Uses STUN for NAT traversal and Socket.IO for signaling.
- Data channel transfer includes backpressure handling for large files.

## Scripts
- `npm run dev` - start signaling server on port 3000

## Troubleshooting
- If phone cannot open the app, verify laptop firewall allows port `3000`.
- If transfer fails, reselect roles and reconnect both devices.
- If channel stays closed, refresh both pages and retry.
