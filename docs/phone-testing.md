# Testing on phones

How to put the customer app and the driver and rider app on real phones, with people playing the
customer, the car driver, the minibus operator and the scooter rider, and the merchant on a laptop.
Written 6 December 2026. This is the check Phases 2 and 3 of `docs/PLAN.md` still need
("seen on a phone").

## What this setup is, honestly

- **It runs on your laptop, not in the cloud.** The API, the portal and the database run on the
  laptop. The phones reach it over the same Wi-Fi or hotspot. A tester somewhere else cannot join
  until Phase 5 deploys it (`docs/deploy.md`).
- **The apps run in Expo Go**, Expo's free app, not as installed apps. Nothing needs an app store,
  an Expo account or a build.
- **Sign-in codes are not sent by SMS.** No SMS provider is chosen yet. In development the code
  appears in the app, filled in for you, and in the API window.
- **Maps is a development stand-in, not Google** (`apps/api/src/lib/maps-standin.ts`). Address
  search offers a short list of places named `TEST …` around the test area. Fares and times are
  estimates from straight-line distance. Real street search needs a Google Maps key, which needs a
  Google Cloud project.
- **No push notifications in Expo Go.** Android removed them from Expo Go. Drivers and riders still
  see new work, because their home screens check every few seconds. Testing notifications needs a
  development build, later.
- **Every person, store, number and place is fake** and labelled `TEST` or `Demo`.

## Before the testers come (on the laptop)

1. Start Docker Desktop and wait until it says it is running.
2. Find where the testers will be: on a phone, long-press the spot in Google Maps and copy the two
   numbers, for example `-25.5310, 28.0950`.
3. In PowerShell, in the project folder:

   ```powershell
   .\scripts\phone-test.ps1 -Center "-25.5310,28.0950"
   ```

   It starts a local database (`ride_phone`, separate from any other database), sets it up, puts
   the demo stores, event and test places around that spot, and prints the laptop's Wi-Fi address
   and one command for each of four windows. It never uses the Supabase database in `.env`.
4. Open four PowerShell windows and paste one printed command into each: the API, the portal, the
   customer app and the driver app. The two app windows each show a QR code.
5. Check the server before anyone picks up a phone. In a fifth window:

   ```powershell
   node scripts/rehearse-phone-flows.mjs http://127.0.0.1:3000
   ```

   It signs in every role and runs a delivery, a ride and an event trip through the API, as the
   apps would. It should end with `31 of 31 steps passed`. If it does not, fix that first; the
   phones will hit the same problem.
6. On one phone, open its web browser at `http://<the laptop's Wi-Fi address>:3000/api/health`. If
   it does not load, allow the ports through the Windows firewall with the command the script
   printed (once, in an administrator PowerShell), and try again.

## On each phone

1. Install **Expo Go** from the Play Store (Android) or the App Store (iPhone). It must be a current
   version: the apps are on Expo SDK 58.
2. Join the same Wi-Fi or hotspot as the laptop.
3. Scan the QR code: the **customer app** window for customers, the **driver app** window for
   drivers, the minibus operator and the scooter rider. On Android scan inside Expo Go; on an iPhone
   use the camera.
4. Allow location when asked. Drivers and riders are matched by where their phone is.
5. Sign in with the number for your role (below): the screen shows `+27`, so type the nine digits
   after it. The code is filled in for you.
6. The first time each number signs in, the app asks you to agree to the terms of use (ADR 0021).
   Tick the box and press "Agree and continue". The pharmacist agrees once in the portal, before a first reply.

If a phone says "Too many requests" at sign-in, wait one minute: phones on one Wi-Fi share an
address, and sign-in is limited to ten requests a minute per address.

## Who plays whom

| Role | Type after +27 | App | Notes |
|---|---|---|---|
| Customer (rides, orders, event seats) | `83 000 0004` (Lerato Customer) | Customer app | Has R150 in the demo wallet |
| Car driver | `82 000 0002` (Sipho Driver) | Driver app | White Toyota Corolla, DEMO 001; documents verified |
| Minibus operator (event trips) | `82 000 0005` (Bongani Minibus) | Driver app | 15-seat Toyota Quantum, DEMO 003; documents verified |
| Scooter rider (deliveries) | `82 000 0003` (Thandi Rider) | Driver app | Red Honda Wave, DEMO 002 |
| Shop owner (Mama's Kitchen, TownSquare Grocery, Kasi Fashion Hub) | `081 000 0001` (Demo Merchant) | Portal, http://localhost:3001 on the laptop | The portal's sign-in code prints in the portal window |
| Pharmacist (Pharm24 only) | `081 000 0002` (Demo Pharmacist) | Portal | Sees pharmacy orders, and no other shop's |
| Admin | `081 000 0000` (Admin User) | Portal | Documents, reports, events. The first time, the portal shows a square to scan with an authenticator app: it appears there as "Kasi Move (test)". Seeding a new database starts it afresh |

The portal takes the whole number, with its leading 0. One phone per role is easiest. With fewer phones, sign out (Profile) and sign in with another number.

## The test, lane by lane

Tick each step. When something goes wrong, write it down as described in the last section, then
carry on if you can.

### Lane 2: a delivery (customer, merchant, scooter rider)

1. **Customer:** open **Stores**, choose **Mama's Kitchen**, add food worth at least R50 (the store's
   minimum), and check out. For the address, type `home` and pick **TEST Home A**. Note the
   **4-digit handover code** the order screen shows (Orders tab, open the order).
2. **Merchant (portal):** Orders, open the new order, and move it to Confirmed, Preparing, then
   Ready for pickup.
3. **Scooter rider:** on the **Dashboard**, go Online. The delivery should appear within a few seconds. Accept it, mark
   it Picked up, then On the way.
4. **Rider at the door:** ask the customer for the handover code and enter it. A wrong code should
   be refused and say how many tries are left.
5. **Customer:** the order should show Delivered.

Check along the way: the customer sees the order's status change at each step; the rider sees the
store's and the customer's positions; the fee appears in the rider's Documents and fees screen (Profile).

### Lane 1: a ride (customer, car driver)

1. **Car driver:** on the **Dashboard**, go Online.
2. **Customer:** on **Home**, **Book a Ride**: pickup `taxi` (**TEST Taxi Rank**), drop-off `clinic` (**TEST Clinic**).
   A price appears for each vehicle; choose Sedan and request.
3. **Car driver:** the ride appears within a few seconds. Accept, Arrived, Start, Complete.
4. **Customer:** sees the driver's name, car and plate once accepted, the status at each step, and
   the fare at the end.

### Lane 1: an event group trip (customers, minibus operator)

1. **Customer:** the **Events** tab, open **Demo Summer Jam**, choose a pickup point, how many seats, and a
   price per seat (the screen shows the lowest it accepts). Send the request.
2. **Minibus operator:** go Online on the Dashboard, then open the **Events** tab. The trip should be listed with the passengers'
   offers. Either **Take** it, or **Counter** once with a higher price per seat.
3. **Customer:** after a take, the trip shows Booked with a 4-digit boarding code. After a counter,
   accept or decline it within 30 minutes.
4. **Minibus operator:** open the trip and enter the passenger's boarding code to board them.

Expected, not a bug: the operator's plate stays hidden until two hours before departure, and the
demo event is a week away. Finishing the trip is only possible after its departure time.

### Also worth trying

- Cancel a ride or an order before it is accepted.
- A report: after a trip, Report from the trip screen; the admin sees it in the portal under Reports.
- Profile, "Sign out on all devices", then sign in again.
- Turn Wi-Fi off and on in the middle of a step: the app should say it has no connection, not crash.

## Real SMS: the owner only, to the owner's own phone (gaps item 24)

Everything above uses development codes, shown in the app. This section sends **real** messages
through BulkSMS (ADR 0016): each costs a credit and reaches a real phone. Use your own number only.
Run it from the main checkout once the BulkSMS change is on `main`.

1. **Type the keys in.** At bulksms.com, **Settings → Developers → API Tokens**, make a token for this
   laptop. Then run this; the first time it creates `apps\api\.env.local` (git ignores it) and opens it
   in Notepad. Type the token id and secret after the `=` signs, save and close. Never paste them into a
   chat, an issue or a commit.

   ```powershell
   .\scripts\sms-smoke.ps1
   ```

2. **Check the token, free.** Run the same command again. It prints "The token works", the credits left
   and BulkSMS's daily quota, and sends nothing.

3. **One message to your phone.** It asks you to type `yes` first:

   ```powershell
   .\scripts\sms-smoke.ps1 -To "+27XXXXXXXXX"
   ```

   Write down the time it was accepted and the time it arrived.

4. **The send cap, through the real API.** Start the API with BulkSMS switched on in that window only.
   The keys come from `apps\api\.env.local`, which `next dev` reads; without `SMS_PROVIDER`, the API
   keeps using the development console, so a normal demo never spends credits. Use the API command
   `scripts\phone-test.ps1` prints, with one more setting at the front:

   ```powershell
   $env:SMS_PROVIDER = "bulksms"; <the API command phone-test.ps1 printed>
   ```

   If your number signed in during a demo today, its codes already count: clear them in `ride_phone`
   first with `.\scripts\phone-test.ps1 -Center "lat,lng" -ResetSignInCodes`. Then, in another window,
   ask for four codes for your number within fifteen minutes:

   ```powershell
   1..4 | ForEach-Object { try { (Invoke-WebRequest -UseBasicParsing -Method Post -Uri http://localhost:3000/api/auth/request-otp -ContentType "application/json" -Body '{"phone":"+27XXXXXXXXX"}').StatusCode } catch { $_.Exception.Response.StatusCode.value__ } }
   ```

   Expected: `200`, `200`, `200`, then `429`, and three messages on the phone. Write the date, the
   times and the four answers in a note for gaps item 24. Only then is the transport WIRED.

The ceiling (`SMS_DAILY_CEILING`, default 500 a day) is not part of this test: it is proven by
`sms-ceiling.int.test.ts` against Postgres, which sends nothing.

## What is expected in this setup (not bugs)

- Only `TEST …` places come up in address search.
- Prices and times are estimates; the map draws straight lines between points.
- No notifications arrive.
- The app icon and splash screen are Expo's defaults: the artwork was never made.
- The minibus plate is hidden on a trip more than two hours away.

## Writing down a problem

For each one, note:

- **Who and where:** the phone's make and model, Android or iOS version, the app, the role.
- **The time**, to the minute, so it can be matched to the API window's log.
- **What you did**, step by step from the last screen that was fine.
- **What you expected**, and **what happened** instead, with the exact words of any message.
- **A screenshot** or a short screen recording, if you can.

Keep the API and portal windows open until the notes are written: their logs show what the server
saw at that minute.

## Afterwards

Close the windows to stop everything. The test data stays in `ride_phone` until the script runs
again (it updates the demo data and moves the event a week ahead). To start completely fresh:

```powershell
docker exec community-ride-db psql -U ride -d postgres -c "drop database ride_phone"
```

## Next steps after this test

- A development build (Expo's `eas build`, which needs a free Expo account) for notifications, and
  an installable app for testers who should not use Expo Go.
- Phase 5's deploy, so testers can use the app from anywhere, not only on the laptop's Wi-Fi.
- A Google Maps key, for real street search, and an SMS provider, for real sign-in codes.
