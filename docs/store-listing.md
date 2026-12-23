# The Google Play listings: words, banners and pictures

Ready to copy into the Play Console once the developer account exists (`docs/store-release.md`, steps 5
to 9). **DOCS ONLY: nothing is uploaded.** The owner approved the words and
both banners on 23 December 2026.

Every sentence describes something the apps do today. Google can remove an app whose listing misleads, so
change this file with the feature it describes. Limits: name 30 characters, short description 80, full
description 4,000 ([set up your app](https://support.google.com/googleplay/android-developer/answer/9859152)).
Not allowed: emojis in the name, ranking or price claims in the name, icon or banner, and quotes from
unnamed users ([metadata policy](https://support.google.com/googleplay/android-developer/answer/9898842)).

## Kasi Move

**App name**

```text
Kasi Move
```

**Short description**

```text
Rides, group trips to events, and local shops delivered. Pay in cash.
```

**Full description**

```text
Kasi Move is a ride and delivery app made for the kasi. It works in Leeuwfontein and surrounds, with local drivers, local shops and local scooter riders.

GET A RIDE
Choose where you are going and see the price before you book. The nearest available driver is asked first. Follow your driver on the map, and pay in cash at the end.
Not travelling alone? Say how many people are coming, and choose a vehicle with enough seats.

ORDER FROM LOCAL SHOPS
Pick a shop, fill your basket and see the delivery fee before you order. The shop prepares it and a scooter rider brings it to your gate. Give the rider your 4-digit code only once your order is in your hands.

GO TO EVENTS TOGETHER
Find an event, choose a pickup point near you and offer a price for your seat. People from the same pickup point share one trip. The operator can accept, or ask for more, and you decide.

TRAVEL WITH MORE PEACE OF MIND
For event trips, you see the number plate from 2 hours before you leave. You can send the trip details to family. If something goes wrong on a ride or an event trip, report it in the app and a person on our team reads it.

YOUR INFORMATION
You sign in with your cellphone number and a code by SMS. There is no password to remember. You can delete your account in the app once your trips and orders are finished.

GOOD TO KNOW
- Payment is in cash, to the driver, the operator or the rider. There are no card payments.
- Kasi Move works only in the areas we serve.
- Kasi Move is not an emergency service. In danger, call 10111, or 112 from a cellphone.
```

**Add only when it is true.** Neither service has a real partner yet, so these stay out until one joins:

```text
SEND A SHOPPING LIST
Write one list for the shops in a complex. An Errand Agent buys it for you, asks before changing anything, and a rider brings it. For customers who have finished a ride or a delivery with us.
```

```text
ORDER FROM THE PHARMACY
Send your order to our partner pharmacy. The pharmacist checks it, answers your questions and seals it before it leaves. Medicine that needs a prescription is only sent once the pharmacist has checked yours. Kasi Move gives no medical advice.
```

## Kasi Move Driver

**App name**

```text
Kasi Move Driver
```

**Short description**

```text
For Kasi Move drivers and scooter riders: rides, deliveries and event trips.
```

**Full description**

```text
Kasi Move Driver is for car, bakkie and minibus drivers and scooter riders who work with Kasi Move in Leeuwfontein and surrounds. Looking for a ride or a delivery? Get the Kasi Move app instead.

BEFORE YOU START
Our team registers you and checks your documents. You cannot take work until you are approved. There is a fee to join and a monthly fee, and our team tells you what they are before you join.

TAKE RIDES
Go online when you want to work. Ride requests near you appear by themselves. Accept one, open the way to the pickup in your maps app, and collect the cash at the end.

DELIVER FOR LOCAL SHOPS
Scooter riders collect orders from local shops and take them to the customer. The customer's 4-digit code finishes the delivery.

DRIVE GROUPS TO EVENTS
With your permit, operating licence, vehicle licence and insurance checked, you see groups who want a trip to an event. Accept their price, or ask for more.

KNOW WHERE YOU STAND
You are paid in cash, straight to you. Our fee is 30% of each ride, event trip and delivery fee. The app lists every fee and every payment. If you owe more than R500, new work waits until you settle.

GOOD TO KNOW
- The app uses your location only while it is open.
- You can delete your account in the app once your open jobs and fees are settled.
- In danger, call 10111, or 112 from a cellphone.
```

## The banners

| App | File | Description for screen readers (140 characters at most) |
|---|---|---|
| Kasi Move | `marketing/brand/kasi-move/play/customer-feature-1024x500.png` | Kasi Move: rides, food and shopping. A white and green delivery scooter on a dark green background. |
| Kasi Move Driver | `marketing/brand/kasi-move/play/driver-feature-1024x500.png` | Kasi Move Driver: drive and deliver in your kasi. A white bakkie and a delivery scooter on a green background. |

Drawn by `node scripts/make-play-banners.mjs` from the logo, the app's heading font and our own 3D renders;
the script stops if a banner is not 1024 × 500 or has transparency
([banner rules](https://support.google.com/googleplay/android-developer/answer/9866151)). Change the words there.

## The screenshots, once a preview build runs on a phone

Google asks for two to eight per app, and at least four of 1080 px or more to be considered for its larger
placements, in the 9:16 shape. The longer side may be at most 2.3 times the shorter. Use made-up names, and
no phone numbers, notifications or network name in the bar at the top. No "download now", "best" or "new".

- **Kasi Move:** home; booking with the price; a ride on the map; a shop; an order on its way; an event.
- **Kasi Move Driver:** online and waiting; a ride request; a delivery; an event trip; earnings.
