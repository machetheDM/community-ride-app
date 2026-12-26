# Try every flow yourself

How to run Community Ride on this laptop and click through it as each person: the customer who
books a ride, the driver who takes it, the customer who orders from a store, the merchant who
accepts the order in the portal, and the scooter rider who delivers it. Written 15 December 2026.

`docs/phone-testing.md` is the longer runbook for a test with several people and phones. This
page is for one person, on one laptop, with or without one Android phone.

## What this is, honestly

- **This demo does not touch the live system** (online since 23 December 2026). Everything here runs on this laptop, against a database in
  Docker that only holds demo data. No real person, number or place is in it.
- **No SMS is sent.** In development the sign-in code is filled in for you on the phone screens,
  and the portal prints its code in the portal's window.
- **Maps is a development stand-in.** Address search offers places named `TEST …` around the
  centre you choose. Fares come from straight-line distance. In the browser the map panel is a
  plain grey box; on a phone react-native-maps draws the map, which nobody has seen on a phone yet.
- **Payment is cash only.** You pay the driver, or pay on delivery. Card needs a licensed payment
  provider, which is not chosen yet; the platform never holds customers' money.
- **Sending a parcel from one person to another is not built.** Deliveries are orders from the
  demo stores. A parcel service is a planned extension (`docs/PLAN.md`, "Small extension").

## Once: set up

1. Start **Docker Desktop** and wait until it says it is running.
2. In PowerShell, in the project folder:

```powershell
npm ci
```

## Each time: start everything

1. Set up the local database and print the commands for each window. The centre can be anywhere;
   use your own location if you will use a phone, so the demo stores are near it:

```powershell
.\scripts\phone-test.ps1 -Center "-26.2650,27.8590"
```

2. Open **four PowerShell windows** in the project folder and paste one printed command into each:
   the API, the portal, the customer app and the driver app.
   - **No phone:** for the two apps, use the two "No phone?" commands the script prints
     (`npx expo start --web`). The apps open in the browser at http://localhost:8081 (customer)
     and http://localhost:8082 (driver and rider). Use two separate browser windows, or one
     normal and one private window, so the two sign-ins do not mix.
   - **An Android phone:** see "On your Android phone" below.
3. Open the portal at http://localhost:3001.
4. Optional, but it proves the server first. In a fifth window, once the API is up:

```powershell
node scripts/rehearse-phone-flows.mjs http://127.0.0.1:3000
```

It should end `51 of 51 steps passed`.

## Demo sign-ins

The apps show `+27`; type the nine digits after it. The first time each number signs in, tick the box to
agree to the terms of use. These numbers are demo accounts in the local
database only.

| Who | App | Type after +27 |
|---|---|---|
| Customer (Lerato) | Customer app | `830000004` |
| Car driver (Sipho) | Driver app | `820000002` |
| Scooter rider (Thandi) | Driver app | `820000003` |
| Minibus operator (Bongani) | Driver app | `820000005` |
| Shop owner (Mama's Kitchen, TownSquare Grocery, Kasi Fashion Hub) | Portal | `0810000001` |
| Pharmacist (Pharm24 only) | Portal | `0810000002` |
| Admin | Portal | `0810000000` |

In the browser, a step that asks you to confirm (sign out, cancel an order, complete a trip) uses
the browser's own OK and Cancel box; on a phone it is the phone's dialog. The portal works at phone
width too: its menu is behind the button at the top left.

The portal asks for the number with its leading 0. Its code prints in the portal's window
(`code is 123456`).

## Flow 1: a ride

1. **Customer app**, signed in as Lerato: tap **Where to?**.
2. Pickup: type `Taxi` and choose **TEST Taxi Rank**. Drop-off: type `Clinic` and choose
   **TEST Clinic**. The fares for each vehicle appear.
3. Choose **Sedan** and tap **Request Sedan**. The screen says it is finding a driver.
4. **Driver app**, signed in as Sipho: tap **Go online**. Allow location when asked. The request
   appears; tap **Accept ride**.
5. The customer's screen changes to "Driver on the way" by itself within a few seconds.
6. As the driver, tap in turn **I have arrived at the pickup**, **Start the trip**, **Complete the trip**.
7. The customer sees **Ride completed** with the fare. The driver's **Earnings** tab now counts it,
   and the fee owed on it shows there and under Profile, **Documents and fees**.
8. As the driver, tap **Go offline** on the home screen when done.

## Flow 2: an order from a store, delivered by scooter

1. **Customer app** as Lerato: tap **Food** (or the **Stores** tab), open **Mama's Kitchen**, add
   two or three items with **+**, and tap **View basket**. The store's minimum order must be reached first;
   the bar says how much more is needed.
2. Delivery address: type `Clinic` and choose **TEST Clinic**. Payment is cash. Tap
   **Place order**.
3. **Portal** as the shop owner (`0810000001`): open **Orders**. The new order is at the top. Click
   **Accept**, then **Start preparing**, then **Ready for pickup**.
4. **Driver app** as Thandi (`820000003`): tap **Go online**. The order appears under "Deliveries
   near you"; tap **Take this delivery**.
5. Tap **I have collected the order**, then **I am on my way**.
6. **Customer app**: open the order from the **Orders** tab. It shows a four-digit **delivery
   code**.
7. As the rider, type that code and tap **Complete delivery**. The rider sees "Delivered", the
   customer's order shows every step ticked, and the portal moves it to history.

## Flow 3: a seat on a group trip to an event

1. **Customer app**: the **Events** tab, open **Demo Summer Jam**, choose a pickup point and seats,
   leave the suggested price, and tap **Ask for a seat**.
2. **Driver app** as Bongani (`820000005`): the **Events** tab shows the waiting group trip; take
   it. The customer's trip then shows a boarding code, which Bongani enters to board them.

## On your Android phone

Yes, one Android phone is enough. The apps run inside **Expo Go**, a free app from the Play
Store, so nothing needs building or installing from us.

1. Install **Expo Go** from the Play Store.
2. Put the phone on the **same Wi-Fi** as the laptop (or the laptop on the phone's hotspot).
3. Use the phone commands the script printed for windows 3 and 4 (`npx expo start --lan`), not the
   browser ones.
4. In Expo Go, scan the QR code in the **customer app** window. Sign in as Lerato.
5. To play the driver on the same phone, go back to Expo Go's home screen and scan the QR code in
   the **driver app** window; each app keeps its own sign-in. Or play the driver in the laptop's
   browser (the "No phone?" command for the driver app only) while the phone is the customer.
6. If the phone cannot reach the laptop, open `http://<laptop Wi-Fi address>:3000/api/health` in
   the phone's browser. If that fails, allow the ports through the Windows firewall once, in an
   administrator PowerShell:

```powershell
New-NetFirewallRule -DisplayName 'Community Ride phone test' -Direction Inbound -Protocol TCP -LocalPort 3000,3001,8081,8082 -Profile Private -Action Allow
```

Push notifications do not work in Expo Go on Android; drivers and riders still see new work,
because their home screens check every few seconds.

## If something goes wrong

- **"Too many requests" at sign-in, or the code never comes.** Each number may only ask for a few
  codes a day, which a long session of testing uses up. Clear the count in the local database:

```powershell
.\scripts\phone-test.ps1 -Center "-26.2650,27.8590" -ResetSignInCodes
```

- **The driver or rider sees no work.** They must be online and near the pickup. In the browser,
  allow location; the browser reports the laptop's position, so start the script with a centre
  near where the laptop is, or test the driver side on the phone.
- **Start again.** Stop the windows and run the script again without `-SkipSeed`. The demo
  accounts, stores and event are set up again; orders and rides you made stay in the history.

## How this was checked

On 15 December 2026, on this laptop, against a throwaway local database: the rehearsal passed
31 of 31, and flows 1 and 2 were clicked through in the browser previews and the portal from
start to finish (customer, driver, merchant and rider screens).
