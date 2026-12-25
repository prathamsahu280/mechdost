# Showing a workshop to customers

For staff, since 2026-12-25. A workshop is on the public page only when three things are true: it is published, its location is checked, and it is not paused. An approval alone does none of the three. The screens say whose turn it is.

## Switch the messages to owners on

The release sends nothing: both switches start off. Switch them on **together**, and only when all three are true:

1. The founder has approved the texts of the bell notice and the emails (Q-WSLIST-1).
2. Meta has approved `workshop_add_location` in both languages (`whatsapp-templates.md`, "Workshop without its location"; `pnpm wa:templates --status --save`).
3. The release with "Finish your listing" and the location in the chat is live.

Then: **Admin → Settings → Notifications**, "Remind owners of a workshop without a location", on; and **Admin → Notifications**, the WhatsApp event "Approved workshop without its location", on. Within ten minutes, between 9 and 21 h, the owners of every workshop without a place hear from us for the first time. On 25 December these were two.

## The two workshops approved before 25 December

Both came from applications without an address and without a place on the map. They stand in **Admin → Partners** with the mark "No location yet". Their address reads "PIN 492001" and their pin is the centre of that PIN code.

**Way 1: the owner sends it (nothing for you to type).** The owner stands at the workshop and sends a location in the MechDost WhatsApp chat, or does it in the workshop portal under "Finish your listing". The messages above ask for it; a phone call does as well. You then get the notice "A workshop asks for a change", and Home shows the workshop under "Waiting for you".

**Way 2: you have the address and the location already, for example from a call.**

1. **Admin → Partners**, open the workshop, **Edit**.
2. Write the address. Put in latitude and longitude. In Google Maps, a long press on the place shows both numbers.
3. Do not tick "location verified" or "published" here. **Save.** Continue with "Check and show" below.

## Check and show

Open the workshop from Home ("Waiting for you", or the count "Workshops to check or show") or from **Admin → Partners**, and read the box "Not shown to customers".

1. **"Waiting for you: check the location"** → **Look at the location.** The address stands above the map. Orange is the place the owner sent, the other pin is the one the workshop has now (dark, or white in the dark theme). **Approve** moves the pin and nothing else: customers still do not see the workshop. **Turn down** asks for a reason; the owner reads it word for word, in the bell, by email and in the portal, also while the switches above are off.
2. **"Waiting for you: is the pin right?"** → **Mark location as checked.** Press it only when you are sure, for example after a call: customers see "Verified" from then on.
3. **"Ready to be shown"** → **Show to customers.** The workshop appears on /workshops within a minute, and its owner is told.

A workshop without a written address cannot reach step 2: the box waits for the owner until the address is there. Write it yourself with **Edit** when you know it.

## When something does not fit

| You see                                                   | Why                                                                                                    | Do                                                                       |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| "Waiting for the owner", and nothing to press             | the address or the place is missing                                                                    | call the owner, or way 2                                                 |
| "This request changed meanwhile"                          | the owner sent a newer place while you looked                                                          | open it again                                                            |
| Shown, but customers do not find it                       | the workshop is set to busy, paused, or more than 25 km away                                           | the marks on its card; the customer's PIN code                           |
| The owner sent a location on WhatsApp and nothing arrived | another number than the one of the account, or two workshops                                           | they got an answer that says so; they can use the portal                 |
| A location in a support ticket                            | somebody whom staff are helping sent it; only owners of a workshop without a checked place are special | the ticket shows `[location]` without the place: ask them where they are |
| The owner got no email                                    | the switch is off, or the address of the account is not confirmed                                      | the notice in the account is there once the switch is on; call           |

The owners are asked three times at most on each channel: at once, after 3 days, after 10 days. It stops as soon as the place was sent.
