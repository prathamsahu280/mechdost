# Roadside area check, 2026-12-10

Founder: "we need to mainly add these cities Bhilai durg, Rajim aur Dhamtari arang and not jagdalpur, ambikapur those r too far"; "all the subpins under them and near them"; "like sub sub pins too". Source of PINs: `packages/db/seed/cg-pincodes.json` (India Post directory, 281 CG PINs). Office lists: 2026 India Post directory CSVs (two republished copies) plus the June 2023 snapshot, union of offices per PIN. Coverage is by 6-digit PIN: there is no level below a PIN, a PIN covers its head/sub office and all its branch offices (villages), listed in section 5.

## 1. Named towns, every PIN

Same-name offices elsewhere are NOT these towns (a "Bhilai" BO sits under Arang 493441, "Kumhari" BOs under 491229/493338, "Maroda" 491885/493889, "Khursipar" 491661/493889): never map by office name. No post office is named Risali, Hudco, Power House or Bhilai-3 Charoda: they are served by 490006 / 490009 / 490020 (Risali, Hudco) and 490026 I E Bhilai / 490025 (Bhilai-3 Charoda, by geography only, not confirmed by a directory).

### Bhilai (incl. Bhilai Nagar, Supela, Jamul, Kumhari, Charoda, Sector areas, IIT, NDC)

| PIN    | Office / note                                                   | District (ours) | On for roadside | Why      | Localities |
| ------ | --------------------------------------------------------------- | --------------- | --------------- | -------- | ---------- |
| 490001 | Bhilai 1 SO                                                     | Durg            | yes             | district | 7          |
| 490004 | NDC Bhilai Nagar (sorting/NDC, no office rows in the directory) | Durg            | yes             | district | 0          |
| 490006 | Maroda Bhilai SO                                                | Durg            | yes             | district | 6          |
| 490009 | Bhilai West SO                                                  | Durg            | yes             | district | 1          |
| 490011 | New Khursipar Bhilai SO                                         | Durg            | yes             | district | 2          |
| 490020 | Smriti Nagar Bhilai SO                                          | Durg            | yes             | district | 2          |
| 490021 | Bhilai East SO                                                  | Durg            | yes             | district | 4          |
| 490022 | S A F Lines Bhilai SO                                           | Durg            | yes             | district | 1          |
| 490023 | Supela Bhilai SO                                                | Durg            | yes             | district | 3          |
| 490024 | Jamul Cement Works, Karanja Bhilai                              | Durg            | yes             | district | 6          |
| 490025 | Bhilai Marshalling Yard SO                                      | Durg            | yes             | district | 4          |
| 490026 | I E Bhilai (Industrial Estate, Bhilai-3 side)                   | Durg            | yes             | district | 1          |
| 490036 | Nandini SO                                                      | Durg            | yes             | district | 12         |
| 490042 | Kumhari                                                         | Durg            | yes             | district | 6          |
| 491002 | IIT Bhilai (institution PIN)                                    | Durg            | yes             | district | 1          |

### Durg (city; no separate cantt or industrial PIN exists in 491001-491008)

| PIN    | Office / note | District (ours) | On for roadside | Why      | Localities |
| ------ | ------------- | --------------- | --------------- | -------- | ---------- |
| 491001 | Durg HO       | Durg            | yes             | district | 27         |

### Rajim (+ Nawapara-Rajim twin town; Fingeshwar side)

| PIN    | Office / note     | District (ours) | On for roadside | Why                            | Localities |
| ------ | ----------------- | --------------- | --------------- | ------------------------------ | ---------- |
| 493885 | Rajim SO          | Gariyaband      | yes             | extra PIN (radius net / Rajim) | 13         |
| 493881 | Nawapara Rajim SO | Raipur          | yes             | district                       | 1          |
| 493992 | Phingeshwar SO    | Gariyaband      | yes             | extra PIN (radius net / Rajim) | 20         |

### Dhamtari (town and Kurud road side)

| PIN    | Office / note                                                                               | District (ours) | On for roadside | Why      | Localities |
| ------ | ------------------------------------------------------------------------------------------- | --------------- | --------------- | -------- | ---------- |
| 493773 | Dhamtari SO                                                                                 | Dhamtari        | yes             | district | 40         |
| 493776 | Rudri SO (Gangrel road)                                                                     | Dhamtari        | yes             | district | 3          |
| 493770 | Bhakhara SO                                                                                 | Dhamtari        | yes             | district | 15         |
| 493778 | Sihawa / Nagri, about 116 km from Raipur: ON only because the whole Dhamtari district is ON | Dhamtari        | yes             | district | 35         |
| 493663 | Kurud SO                                                                                    | Dhamtari        | yes             | district | 26         |
| 493662 | Magarlod SO                                                                                 | Dhamtari        | yes             | district | 10         |

### Arang

| PIN    | Office / note | District (ours) | On for roadside | Why      | Localities |
| ------ | ------------- | --------------- | --------------- | -------- | ---------- |
| 493441 | Arang SO      | Raipur          | yes             | district | 16         |

### Near towns

| PIN    | Office / note | District (ours) | On for roadside | Why      | Localities |
| ------ | ------------- | --------------- | --------------- | -------- | ---------- |
| 493661 | Abhanpur      | Raipur          | yes             | district | 24         |
| 491111 | Patan         | Durg            | yes             | district | 16         |
| 491331 | Dhamdha       | Durg            | yes             | district | 14         |
| 491107 | Utai          | Durg            | yes             | district | 10         |

Missing from our seed or production table: none. Every PIN above is in `cg-pincodes.json` (checked); production rows are added by `pnpm db:seed:cg-pincodes`, which is add-only.

## 2. Summary

- PINs ON by default: **58** (52 by district: Raipur, Durg, Dhamtari; 6 by the extra-PIN list). Seed has 281 CG PINs, so 223 stay off.
- Post-office localities (HO/SO/BO) under the ON PINs: **516**.
- Farthest ON PIN from Raipur: 493778 (115.8 km, Nagri SO, Dhamtari).
- ON PINs more than 100 km from Raipur (Dhamtari is on as a whole district; switch single PINs off by turning the district off and listing the PINs you want in the extra list):
  - 493778 Nagri SO (Dhamtari): 115.8 km (position from the directory, see caveat 3)

Caveats:

1. **OSM Nominatim cross-check is partial.** Nominatim answered the first requests (PIN 490001 to about 490024) and then began answering HTTP 629 to every request from this machine (ours at 1 request per second with the generic user agent `MechDost-data-check/1.0`; a second agent on the same network was throttled the same way). We did not work around the block. Where an OSM answer was fetched the OSM district column below shows it, otherwise "no OSM answer". Independent corroboration of named towns came from api.postalpincode.in (India Post data) and several directory sites, see `pin-research-2/named-towns-pins.md`; OSM did confirm Kumhari 490042 (town, Durg, postcode 490042).
2. **Seed centroids are weak.** For 100+ PINs the seed centroid is a district fallback or the median of branch-office rows that the directory geocodes to a placeholder (21.5, 81.5 / 21.5, 81.2). Distances below therefore use the head office coordinate when valid, else the median of its sub-office (SO) coordinates, else of its branch offices, else the seed centroid ("position from" column).
3. The directory also has plain wrong coordinates (for example Bhilai 1 SO at 21.72, 81.53; Nawapara Rajim at 20.58, 81.51). A distance flag, and an OSM district that differs (OSM was asked about this same noisy point), is a prompt to look, not proof that our PIN district is wrong.
4. Roadside requests carry the customer GPS point and must be within 30 km of the PIN centre, so a poor PIN centre can refuse a customer inside the PIN. Improving centroids is a separate data task (queued).

## 3. Radius net (25 km), what was added and what was not

Constant `RSA_NET_RADIUS_KM = 25` and the town centres (Bhilai 21.2092,81.4285; Durg 21.1904,81.2849; Rajim 20.9654,81.8800; Dhamtari 20.7071,81.5497; Arang 21.1960,81.9690) are in `packages/shared/src/rsa-area.ts` and only built the default extra list once. PINs whose district is off and whose position is within 25 km of a town:

| PIN    | Office                | District     | Town     | km   | km to Raipur | Decision                                                                                                            |
| ------ | --------------------- | ------------ | -------- | ---- | ------------ | ------------------------------------------------------------------------------------------------------------------- |
| 491222 | Sikosa SO             | Balod        | Durg     | 3.0  | 33.5         | ON (extra)                                                                                                          |
| 491230 | Dondi SO              | Balod        | Durg     | 7.5  | 29.0         | ON (extra)                                                                                                          |
| 491338 | Khamaria SO Durg      | Bemetara     | Bhilai   | 5.9  | 26.5         | ON (extra)                                                                                                          |
| 491340 | Nandghat SO           | Bemetara     | Bhilai   | 10.3 | 11.5         | LEFT OUT: position 11.5 km from Raipur, but Nandghat is in Bemetara district, coordinate looks wrong; check by hand |
| 491665 | Ambagarh Chowki SO    | Rajnandgaon  | Bhilai   | 11.2 | 29.6         | LEFT OUT: Ambagarh Chowki is far south-west of Durg; coordinate looks wrong                                         |
| 491881 | Khairagarh Raj SO     | Rajnandgaon  | Durg     | 22.5 | 55.3         | LEFT OUT: Khairagarh area, about 55 km from Raipur and not near Durg; coordinate looks wrong                        |
| 491993 | Saja SO               | Bemetara     | Bhilai   | 22.2 | 25.2         | LEFT OUT: Saja, about 45 km north of Durg in reality; coordinate looks wrong                                        |
| 493113 | Hathband SO           | Baloda Bazar | Dhamtari | 21.5 | 39.8         | LEFT OUT: Hathband shares a point with Rawan; coordinate looks wrong                                                |
| 493196 | Grasim Vihar Rawan SO | Baloda Bazar | Dhamtari | 21.5 | 39.8         | LEFT OUT: Rawan shares a point with Hathband; coordinate looks wrong                                                |
| 493445 | Mahasamund SO         | Mahasamund   | Arang    | 17.2 | 48.7         | ON (extra, Mahasamund town)                                                                                         |
| 493448 | Komakhan SO           | Mahasamund   | Bhilai   | 21.8 | 1.1          | LEFT OUT: Komakhan shown 1 km from Raipur; it is in Mahasamund district, coordinate wrong                           |
| 493551 | Pithora SO            | Mahasamund   | Bhilai   | 10.9 | 11.1         | LEFT OUT: Pithora shown 11 km from Raipur; it is in Mahasamund district, coordinate wrong                           |
| 493885 | Rajim SO              | Gariyaband   | Rajim    | 1.0  | 40.5         | ON (extra)                                                                                                          |
| 493887 | Kopra SO              | Gariyaband   | Dhamtari | 23.0 | 83.9         | LEFT OUT: Kopra shares a point with Gohrapadar (placeholder); check by hand                                         |
| 493891 | Gohrapadar SO         | Gariyaband   | Dhamtari | 23.0 | 83.9         | LEFT OUT: Gohrapadar shares a point with Kopra (placeholder); check by hand                                         |
| 493992 | Phingeshwar SO        | Gariyaband   | Rajim    | 17.3 | 53.5         | ON (extra, Fingeshwar)                                                                                              |

PINs just outside the net (25 to 35 km), not ON, for the founder to add by hand if wanted:

| PIN    | Office                | District     | Nearest town | km   | km to Raipur |
| ------ | --------------------- | ------------ | ------------ | ---- | ------------ |
| 491223 | Gunderdehi SO         | Balod        | Bhilai       | 28.7 | 37.7         |
| 491225 | Arjunda SO            | Balod        | Durg         | 27.7 | 63.8         |
| 491226 | Balod Town SO         | Balod        | Durg         | 33.2 | 56.8         |
| 491335 | Bemetara Nyayalay S.O | Bemetara     | Durg         | 28.4 | 55.8         |
| 491441 | Rajnandgaon HO        | Rajnandgaon  | Durg         | 27.7 | 63.8         |
| 493222 | Bhatgaon SO Raipur    | Baloda Bazar | Arang        | 27.7 | 8.0          |
| 493229 | Watgan SO             | Baloda Bazar | Arang        | 32.9 | 67.3         |
| 493332 | Baloda Bazar SO       | Baloda Bazar | Arang        | 25.4 | 50.5         |
| 493449 | Bagbahra SO           | Mahasamund   | Arang        | 32.3 | 66.4         |
| 493888 | Mainpur SO            | Gariyaband   | Arang        | 27.7 | 8.0          |
| 493890 | Deobhog SO            | Gariyaband   | Arang        | 27.7 | 8.0          |
| 494333 | Narharpur S.O         | Kanker       | Dhamtari     | 29.6 | 89.2         |
| 494337 | Charama S.O           | Kanker       | Dhamtari     | 30.9 | 89.1         |

Jagdalpur 494001 (Bastar) and Ambikapur 497001 (Surguja) are OFF, by design.

## 4. Every PIN that is ON

| PIN    | Office / locality          | District   | Position from | km to nearest named town | km to Raipur | Why on                         | Flag                 | OSM district  | Localities |
| ------ | -------------------------- | ---------- | ------------- | ------------------------ | ------------ | ------------------------------ | -------------------- | ------------- | ---------- |
| 490001 | Bhilai 1 SO                | Durg       | offices:PO    | 4.2 (Durg)               | 36.0         | district                       | -                    | Durg          | 7          |
| 490004 |                            | Durg       | seed-centroid | 5.9 (Durg)               | 30.8         | district                       | -                    | Durg          | 0          |
| 490006 | Maroda Bhilai SO           | Durg       | offices:PO    | 11.9 (Durg)              | 46.6         | district                       | -                    | Durg          | 6          |
| 490009 | Bhilai West SO             | Durg       | offices:PO    | 0.3 (Bhilai)             | 21.7         | district                       | -                    | Durg          | 1          |
| 490011 | New Khursipar Bhilai SO    | Durg       | offices:PO    | 3.3 (Durg)               | 33.5         | district                       | -                    | Durg          | 2          |
| 490020 | Smriti Nagar Bhilai SO     | Durg       | offices:PO    | 2.2 (Durg)               | 36.5         | district                       | -                    | Durg          | 2          |
| 490021 | Bhilai East SO             | Durg       | offices:PO    | 35.1 (Bhilai)            | 33.8         | district                       | OSM district differs | Bemetara      | 4          |
| 490022 | S A F Lines Bhilai SO      | Durg       | offices:PO    | 79.6 (Bhilai)            | 72.8         | district                       | OSM district differs | Bemetara      | 1          |
| 490023 | Supela Bhilai SO           | Durg       | offices:PO    | 4.9 (Durg)               | 32.9         | district                       | -                    | Durg          | 3          |
| 490024 | Jamul Cement Works SO      | Durg       | offices:PO    | 14.5 (Dhamtari)          | 67.1         | district                       | OSM district differs | Balod         | 6          |
| 490025 | Bhilai Marshalling Yard SO | Durg       | offices:PO    | 6.1 (Bhilai)             | 27.4         | district                       | -                    | Durg          | 4          |
| 490026 | I E Bhilai SO              | Durg       | offices:PO    | 27.0 (Durg)              | 48.4         | district                       | OSM district differs | Balod         | 1          |
| 490036 | Nandini SO                 | Durg       | offices:PO    | 3.9 (Durg)               | 32.5         | district                       | -                    | Durg          | 12         |
| 490042 | Kumhari SO                 | Durg       | offices:PO    | 66.4 (Bhilai)            | 68.2         | district                       | OSM district differs | Bemetara      | 6          |
| 491001 | Durg HO                    | Durg       | offices:HO    | 1.0 (Durg)               | 37.3         | district                       | OSM district differs | Rajnandgaon   | 27         |
| 491002 | IIT Bhilai S.O             | Durg       | offices:PO    | 6.4 (Durg)               | 32.8         | district                       | -                    | Durg          | 1          |
| 491107 | Utai SO                    | Durg       | offices:PO    | 33.3 (Dhamtari)          | 55.6         | district                       | OSM district differs | Balod         | 10         |
| 491111 | Patan SO Durg              | Durg       | offices:PO    | 17.4 (Bhilai)            | 26.8         | district                       | -                    | Durg          | 16         |
| 491221 | Anda SO                    | Durg       | offices:PO    | 1.0 (Durg)               | 37.3         | district                       | -                    | no OSM answer | 16         |
| 491222 | Sikosa SO                  | Balod      | offices:PO    | 3.0 (Durg)               | 33.5         | extra PIN (radius net / Rajim) | -                    | no OSM answer | 17         |
| 491230 | Dondi SO                   | Balod      | offices:PO    | 7.5 (Durg)               | 29.0         | extra PIN (radius net / Rajim) | -                    | no OSM answer | 10         |
| 491331 | Dhamdha SO                 | Durg       | offices:PO    | 5.9 (Durg)               | 30.8         | district                       | -                    | no OSM answer | 14         |
| 491338 | Khamaria SO Durg           | Bemetara   | offices:PO    | 5.9 (Bhilai)             | 26.5         | extra PIN (radius net / Rajim) | -                    | no OSM answer | 3          |
| 492001 | Raipur HO                  | Raipur     | offices:HO    | 21.8 (Bhilai)            | 1.1          | district                       | -                    | no OSM answer | 10         |
| 492002 | Mantralaya Raipur SO       | Raipur     | offices:PO    | 13.8 (Bhilai)            | 23.8         | district                       | -                    | no OSM answer | 1          |
| 492003 | Urla SO                    | Raipur     | offices:PO    | 22.5 (Bhilai)            | 6.4          | district                       | -                    | no OSM answer | 1          |
| 492004 | Pandri SO                  | Raipur     | offices:PO    | 24.2 (Bhilai)            | 2.9          | district                       | -                    | no OSM answer | 2          |
| 492005 | Vidhan Sabha SO Raipur     | Raipur     | offices:PO    | 21.8 (Bhilai)            | 1.1          | district                       | -                    | no OSM answer | 1          |
| 492008 | WRSColony SO               | Raipur     | offices:PO    | 23.2 (Bhilai)            | 3.0          | district                       | -                    | no OSM answer | 1          |
| 492009 | Gudhiyari SO               | Raipur     | offices:PO    | 24.9 (Bhilai)            | 3.5          | district                       | -                    | no OSM answer | 2          |
| 492010 | Ravi Shankar University SO | Raipur     | offices:PO    | 5.4 (Bhilai)             | 16.9         | district                       | -                    | no OSM answer | 2          |
| 492012 | Krishak Nagar SO           | Raipur     | offices:PO    | 27.7 (Arang)             | 8.0          | district                       | -                    | no OSM answer | 1          |
| 492013 | Sunder Nagar SO            | Raipur     | offices:PO    | 22.6 (Bhilai)            | 12.4         | district                       | -                    | no OSM answer | 4          |
| 492014 | Saddu SO                   | Raipur     | offices:PO    | 27.7 (Arang)             | 8.0          | district                       | -                    | no OSM answer | 1          |
| 492015 | Mana Camp SO               | Raipur     | offices:PO    | 26.1 (Arang)             | 11.1         | district                       | -                    | no OSM answer | 3          |
| 492016 | Mana Basti SO              | Raipur     | offices:PO    | 21.8 (Bhilai)            | 1.1          | district                       | -                    | no OSM answer | 1          |
| 492017 | IBC Raipur PO              | Raipur     | offices:PO    | 21.4 (Bhilai)            | 0.0          | district                       | -                    | no OSM answer | 1          |
| 492018 | Sector 27 Naya Raipur SO   | Raipur     | offices:PO    | 13.8 (Bhilai)            | 23.8         | district                       | -                    | no OSM answer | 2          |
| 492099 | Tatibandh SO               | Raipur     | offices:PO    | 16.4 (Bhilai)            | 5.5          | district                       | -                    | no OSM answer | 2          |
| 492101 | Mandir Hasod SO            | Raipur     | offices:PO    | 20.0 (Bhilai)            | 13.5         | district                       | -                    | no OSM answer | 5          |
| 492109 | Panduka SO                 | Dhamtari   | offices:PO    | 21.5 (Dhamtari)          | 39.8         | district                       | -                    | no OSM answer | 11         |
| 493111 | Mandhar Cement Factory SO  | Raipur     | offices:PO    | 1.9 (Bhilai)             | 22.5         | district                       | -                    | no OSM answer | 13         |
| 493114 | Tilda - Neora S.O          | Raipur     | offices:PO    | 27.7 (Arang)             | 8.0          | district                       | -                    | no OSM answer | 6          |
| 493116 | Baikunth SO                | Raipur     | offices:PO    | 38.2 (Arang)             | 31.4         | district                       | -                    | no OSM answer | 8          |
| 493221 | Birgaon SO                 | Raipur     | offices:PO    | 24.3 (Bhilai)            | 6.4          | district                       | -                    | no OSM answer | 8          |
| 493225 | Kharora SO                 | Raipur     | offices:PO    | 13.4 (Bhilai)            | 8.0          | district                       | -                    | no OSM answer | 25         |
| 493441 | Arang SO                   | Raipur     | offices:PO    | 0.4 (Arang)              | 35.6         | district                       | -                    | no OSM answer | 16         |
| 493445 | Mahasamund SO              | Mahasamund | offices:PO    | 17.2 (Arang)             | 48.7         | extra PIN (radius net / Rajim) | -                    | no OSM answer | 33         |
| 493661 | Abhanpur SO                | Raipur     | offices:PO    | 16.9 (Rajim)             | 25.2         | district                       | -                    | no OSM answer | 24         |
| 493662 | Magarlod SO                | Dhamtari   | offices:PO    | 22.1 (Rajim)             | 47.1         | district                       | -                    | no OSM answer | 10         |
| 493663 | Kurud SO                   | Dhamtari   | offices:PO    | 22.2 (Dhamtari)          | 47.5         | district                       | -                    | no OSM answer | 26         |
| 493770 | Bhakhara SO                | Dhamtari   | offices:PO    | 21.5 (Dhamtari)          | 39.8         | district                       | -                    | no OSM answer | 15         |
| 493773 | Dhamtari IWard SO          | Dhamtari   | offices:PO    | 0.3 (Dhamtari)           | 61.3         | district                       | -                    | no OSM answer | 40         |
| 493776 | Rudri SO                   | Dhamtari   | offices:PO    | 5.0 (Dhamtari)           | 66.0         | district                       | -                    | no OSM answer | 3          |
| 493778 | Nagri SO                   | Dhamtari   | offices:PO    | 55.2 (Dhamtari)          | 115.8        | district                       | >100 km from Raipur  | no OSM answer | 35         |
| 493881 | Nawapara Rajim SO          | Raipur     | offices:PO    | 14.6 (Dhamtari)          | 75.6         | district                       | -                    | no OSM answer | 1          |
| 493885 | Rajim SO                   | Gariyaband | offices:PO    | 1.0 (Rajim)              | 40.5         | extra PIN (radius net / Rajim) | -                    | no OSM answer | 13         |
| 493992 | Phingeshwar SO             | Gariyaband | offices:PO    | 17.3 (Rajim)             | 53.5         | extra PIN (radius net / Rajim) | -                    | no OSM answer | 20         |

Note: Raipur-district PINs that are Raipur city PINs are local PINs in production (always available as before); they are listed because the seed files them under Raipur.

## 5. Post offices (localities) under every ON PIN

- **490001** (Durg, 7): A O Bhilai SO (PO); Bhilai 1 SO (PO); Bhilai Boria SO (PO); ISPAT BHAWAN BHILAI SO (PO); Jawahar Market Bhilai SO (PO); Sector 2 Bhilai SO (PO); Sector 3 Bhilai SO (PO)
- **490004** (Durg, 0): no office rows in the directory
- **490006** (Durg, 6): Civic Centre Bhilai SO (PO); Maroda Bhilai SO (PO); Nawagaon Bhilai SO (PO); Sector 5 Bhilai SO (PO); Sector 6 Bhilai SO (PO); Sector 7 Bhilai SO (PO)
- **490009** (Durg, 1): Bhilai West SO (PO)
- **490011** (Durg, 2): Khursipar Bhilai SO (PO); New Khursipar Bhilai SO (PO)
- **490020** (Durg, 2): Motilal Nehru Nagr Bhilai SO (PO); Smriti Nagar Bhilai SO (PO)
- **490021** (Durg, 4): Aundhi BO (BO); Auri BO (BO); Bhilai East SO (PO); Sirsakala BO (BO)
- **490022** (Durg, 1): S A F Lines Bhilai SO (PO)
- **490023** (Durg, 3): Kohka Bhilai SO (PO); Supela Bhilai SO (PO); Vaishali Nagar Bhilai SO (PO)
- **490024** (Durg, 6): Dhaur BO (BO); Jamul Cement Works SO (PO); Karanja Bhilai BO (BO); Kurud BO (BO); Nardha BO (BO); Surdung BO (BO)
- **490025** (Durg, 4): Bhilai Marshalling Yard SO (PO); Deobaloda BO (BO); Janjgiri BO (BO); Urla BO (BO)
- **490026** (Durg, 1): I E Bhilai SO (PO)
- **490036** (Durg, 12): Ahiwara BO (BO); Bhimbhori BO (BO); Girhola BO (BO); Godhi BO (BO); Gondgiri BO (BO); Gudheli BO (BO); Hasda BO (BO); Kodia BO (BO); Medesara BO (BO); Murmunda BO (BO); Nandini Khundini BO (BO); Nandini SO (PO)
- **490042** (Durg, 6): Amleshwar BO (BO); Kapasda BO (BO); Kumhari SO (PO); Limtara BO (BO); Oteband BO (BO); Pahanda BO (BO)
- **491001** (Durg, 27): Anjora BO (BO); Bhendsar BO (BO); Borai BO (BO); Bori BO (BO); Borsi SO (PO); Chicha BO (BO); Durg HO (HO); Durg Kutchery SO (PO); Durg R S SO (PO); Durg Sadar Bazar SO (PO); Hanoda BO (BO); Hirri BO (BO); Jeora Sirsa BO (BO); Kasaridih Durg SO (PO); Litia Semaria BO (BO); Malvia Nagar Durg SO (PO); Mohan Nagar Durg SO (PO); Nagpura BO (BO); Nandkatti BO (BO); Nawagaon Purda BO (BO); Padmanabhpur Durg SO (PO); Pisegaon BO (BO); Pulgaon Durg SO (PO); Purda BO (BO); Rasmara BO (BO); Temri BO (BO); Tumakala BO (BO)
- **491002** (Durg, 1): IIT Bhilai S.O (PO)
- **491107** (Durg, 10): Dundera BO (BO); Fekari BO (BO); Khopli BO (BO); Newai BO (BO); Pahandor BO (BO); Patora BO (BO); Pauwara BO (BO); Purai BO (BO); Selud BO (BO); Utai SO (PO)
- **491111** (Durg, 16): Batang BO (BO); Bathena BO (BO); Bhansuli BO (BO); Borid BO (BO); Darbarmokhli BO (BO); Devada BO (BO); Gujra BO (BO); Jamgaon BO (BO); Kesra BO (BO); Khamaria BO (BO); Mahudajhit BO (BO); Patan SO Durg (PO); Sankra BO (BO); Santra BO (BO); Tarra BO (BO); Teligundra BO (BO)
- **491221** (Durg, 16): Albaras BO (BO); Anda SO (PO); Chandkhuri BO (BO); Dagania BO (BO); Gadadih BO (BO); Kanakote BO (BO); Kuthrel BO (BO); Machandur BO (BO); Marra BO (BO); Matwari BO (BO); Nikum BO (BO); Pauha BO (BO); Risama BO (BO); Sirri BO (BO); Tamora BO (BO); Vinayakpur BO (BO)
- **491222** (Balod, 17): Arkar BO (BO); Armarikala BO (BO); Barbaspur BO (BO); Batrel BO (BO); Belaudi BO (BO); Bhatagaon BO (BO); Chandnbirhi BO (BO); Charbhatha (BO); Hardi BO (BO); Mahud BO (BO); Mohara BO (BO); Pairi BO (BO); Palari BO (BO); Parsada BO (BO); Rajauli BO (BO); Sanoud BO (BO); Sikosa SO (PO)
- **491230** (Balod, 10): Amadula BO (BO); Bharritola Bo (BO); CHIHARO B.O. (BO); Dondi SO (PO); Gudum Bo (BO); Kotagaon BO (BO); MATHENA B.O. (BO); Mahamaya Mines (BO); Surdongar (BO); Themabujurg BO (BO)
- **491331** (Durg, 14): Barhapur BO (BO); Bhatagaon BO (BO); Deokar BO (BO); Deori BO (BO); Dhamdha SO (PO); Gadadih BO (BO); Ghota BO (BO); Ghotwani BO (BO); Kareli BO (BO); Parpodi BO (BO); Pendrawan BO (BO); Rajpur BO (BO); Raunda BO (BO); Sahaspur BO (BO)
- **491338** (Bemetara, 3): Hatranka BO (BO); Khamaria SO Durg (PO); Tipani BO (BO)
- **492001** (Raipur, 10): Byron Bazar SO (PO); Chhotapara SO (PO); Dayanand Nagar SO (PO); Kalibadi SO (PO); NDC Raipur (PO); Purani Basti SO Raipur (PO); Raipur HO (HO); Raipur Kutchery SO (PO); Ravigram SO (PO); Vivekanand Ashram SO (PO)
- **492002** (Raipur, 1): Mantralaya Raipur SO (PO)
- **492003** (Raipur, 1): Urla SO (PO)
- **492004** (Raipur, 2): Pandri SO (PO); Shanker Nagar SO (PO)
- **492005** (Raipur, 1): Vidhan Sabha SO Raipur (PO)
- **492008** (Raipur, 1): WRSColony SO (PO)
- **492009** (Raipur, 2): Gudhiyari SO (PO); Raipur Ganj SO (PO)
- **492010** (Raipur, 2): Ravi Shankar University SO (PO); Science College SO (PO)
- **492012** (Raipur, 1): Krishak Nagar SO (PO)
- **492013** (Raipur, 4): Mathpurena BO (BO); Raipura BO (BO); Rajkumar College BO (BO); Sunder Nagar SO (PO)
- **492014** (Raipur, 1): Saddu SO (PO)
- **492015** (Raipur, 3): Deopuri BO (BO); Mana Camp SO (PO); Sejbahar BO (BO)
- **492016** (Raipur, 1): Mana Basti SO (PO)
- **492017** (Raipur, 1): IBC Raipur PO (PO)
- **492018** (Raipur, 2): Rakhi B.O (BO); Sector 27 Naya Raipur SO (PO)
- **492099** (Raipur, 2): Tatibandh SO (PO); Tenduwa BO (BO)
- **492101** (Raipur, 5): Chand Khuri BO (BO); Godhi BO (BO); Kurud Camp BO (BO); Mandir Hasod SO (PO); Palod BO (BO)
- **492109** (Dhamtari, 11): Atarmara BO (BO); Baruka B.O (BO); Dhaurabhata BO (BO); Ghatkarra B.O (BO); Hasda BO (BO); Loharsi BO (BO); Mundibhawar BO (BO); Panduka SO (PO); Pathar BO (BO); Pond BO (BO); Tourenga B.O (BO)
- **493111** (Raipur, 13): Akoli BO (BO); Barbanda BO (BO); Chhapora BO (BO); Dondekala BO (BO); GSi BO (BO); Girod BO (BO); Mandhar BO (BO); Mandhar Cement Factory SO (PO); Mohdi BO (BO); Nagargaon BO (BO); Nardaha BO (BO); Siltara BO (BO); Tarra BO (BO)
- **493114** (Raipur, 6): Bhumiya B.O (BO); Champa BO (BO); Deori BO (BO); Sarora BO (BO); Tilda - Neora S.O (PO); Tilda RS BO (BO)
- **493116** (Raipur, 8): Baheradih B.O (BO); Baikunth SO (PO); Chhataud BO (BO); Madhi BO (BO); Manohara BO (BO); Pathari BO (BO); Silyari BO (BO); Tadwa BO (BO)
- **493221** (Raipur, 8): Birgaon SO (PO); Deori BO (BO); Dharsiwa BO (BO); Khairkhut BO (BO); Kurra BO (BO); Sarora BO (BO); Sondra BO (BO); Tarpongi BO (BO)
- **493225** (Raipur, 25): Adsena BO (BO); Amodi BO (BO); Amsena BO (BO); Bana BO (BO); Bangoli BO (BO); Banrasi BO (BO); Beldar Seoni BO (BO); Bhainsa BO (BO); Bhandarpuri BO (BO); Chhadiya B.O (BO); Chicholi BO (BO); Deortilda BO (BO); Ganiyari BO (BO); Kanki BO (BO); Kathiai BO (BO); Kharora SO (PO); Khauli BO (BO); Khauna BO (BO); Korasi BO (BO); Kosrangi BO (BO); Mohra BO (BO); Mohrenga BO (BO); Raikhera BO (BO); Saragaon BO (BO); Tekarikunda BO (BO)
- **493441** (Raipur, 16): Akolikala B.O (BO); Arang SO (PO); Bhansoj BO (BO); Bhilai BO (BO); Chhatera BO (BO); Chikhali BO (BO); Farfod BO (BO); Ganod BO (BO); Gaurbhat BO (BO); Gullu BO (BO); Kurud Kutela BO (BO); Lakholi BO (BO); Paragaon BO (BO); Rasni BO (BO); Rewa Lakholi BO (BO); Samoda BO (BO)
- **493445** (Mahasamund, 33): Achanakpur BO (BO); Achholi B.O (BO); Bamhani BO (BO); Belsonda BO (BO); Bemcha BO (BO); Bhoring BO (BO); Birkoni BO (BO); Bodrabandha B.O (BO); Dhansuli BO (BO); Garhseoni BO (BO); Ghodari B.O (BO); Jalki BO (BO); Joba BO (BO); Kamrod BO (BO); Kanekera BO (BO); Kauwajhar B.O. (BO); Khairjhithi B.O (BO); Khamaria BO (BO); Khatti BO (BO); Lafinkhurd BO (BO); Lahangar BO (BO); Machewa B.O (BO); Mahasamund SO (PO); Malidih BO (BO); Mohandi BO (BO); Pacheda BO (BO); Pasid BO (BO); Sher B.O (BO); Sirpur BO (BO); Sorid BO (BO); Tamora BO (BO); Tumgaon BO (BO); Tusda BO (BO)
- **493661** (Raipur, 24): Abhanpur SO (PO); Bendri BO (BO); Bhurka BO (BO); Chandi Bazar BO (BO); Chhachhanpairi BO (BO); Darba BO (BO); Hasda11 BO (BO); Kathia11 BO (BO); Kendri BO (BO); Khola BO (BO); Khorpa BO (BO); Kolar BO (BO); Kondapar BO (BO); Kurru BO (BO); Manikchouri BO (BO); PJamgaon BO (BO); Parsada BO (BO); Piprod BO (BO); Pond BO (BO); Seoni BO (BO); Sunderkera BO (BO); Tamaseoni BO (BO); Tekari BO (BO); Uparwara BO (BO)
- **493662** (Dhamtari, 10): Belardona BO (BO); Bhothidih BO (BO); Birjhuli BO (BO); Girod BO (BO); Kareli Chhoti BO (BO); Kundel BO (BO); Magarlod SO (PO); Megha BO (BO); Mohdi BO (BO); Sargi BO (BO)
- **493663** (Dhamtari, 26): Achhoti BO (BO); Bagod BO (BO); Barna BO (BO); Bhaismundi BO (BO); Bhatagaon BO (BO); Charmudia BO (BO); Chhati BO (BO); Chorbhatti B.O (BO); Dahdaha BO (BO); Donar B.O (BO); Gatapar B.O (BO); Gudguda B.O (BO); Jhiriya BO (BO); Joratarai B.O (BO); Kandel BO (BO); Katalbod BO (BO); Kulhadi B.O (BO); Kurud SO (PO); Mandraud BO (BO); Marod BO (BO); Nari BO (BO); Parkhanda BO (BO); Puri BO (BO); Sankari BO (BO); Seonikala BO (BO); Sirri BO (BO)
- **493770** (Dhamtari, 15): Amlidih B.O (BO); Anwari BO (BO); Bhakhara SO (PO); Bhendra BO (BO); Dahi BO (BO); Doma BO (BO); GJamgoan BO (BO); Joratarai BO (BO); Kachna BO (BO); Korra BO (BO); Kosamsara BO (BO); Madeli BO (BO); Rampur BO (BO); Semra BO (BO); Silouti BO (BO)
- **493773** (Dhamtari, 40): Achhota BO (BO); Amdi - II B.O (BO); Amdi BO (BO); Aroud BO (BO); Bagtarai B.O (BO); Banraud BO (BO); Bazar Kurridih BO (BO); Bhandarwadi B.O (BO); Bhanpuri B.O (BO); Bhothapara B.O (BO); Bhothli BO (BO); Borsi BO (BO); Chanagaon BO (BO); Chhuhi BO (BO); Dargahan B.O (BO); Demar BO (BO); Dhamtari DBWard SO (PO); Dhamtari IWard SO (PO); Dhamtari SO (PO); Dugli BO (BO); Gattasilli BO (BO); Jabarra B.O (BO); Jhuratarai BO (BO); Kalartarai B.O (BO); Karaiha BO (BO); Kekra Kholi B.O (BO); Keregaon BO (BO); Khadma (Mal) B.O (BO); Khapri B.O (BO); Kharenga BO (BO); Kukrel BO (BO); Loharsi BO (BO); Mohmalla B.O (BO); Munaikera B.O (BO); Potiadih BO (BO); Sambalpur BO (BO); Saraitola B.O (BO); Singhpur BO (BO); Sonjhari B.O (BO); Tarsiwa BO (BO)
- **493776** (Dhamtari, 3): Bhatgaon BO (BO); RSPColony Gangrel BO (BO); Rudri SO (PO)
- **493778** (Dhamtari, 35): Akawari B.O (BO); Amali BO (BO); Bahigaon BO (BO); Banspani B.O (BO); Belar Bahra BO (BO); Belar Bazar BO (BO); Bhainsamuda B.O (BO); Bhursidongri BO (BO); Birgudi BO (BO); Chameda B.O (BO); Deopur BO (BO); Dongardulla BO (BO); Farsia BO (BO); Garhdongri BO (BO); Ghatula BO (BO); Ghoragaon B.O (BO); Ghorawad BO (BO); Ghotgaon BO (BO); Karhi B.O (BO); Karraghati B.O (BO); Kaspur BO (BO); Kattigaon B.O (BO); Khallari B.O (BO); Khamaria BO (BO); Malhari B.O (BO); Nagri SO (PO); Podagaon BO (BO); Rajpur BO (BO); Risgaon B.O (BO); Sankra BO (BO); Semra BO (BO); Sihawa BO (BO); Sirsida B.O (BO); Sondur Project BO (BO); Umargaon BO (BO)
- **493881** (Raipur, 1): Nawapara Rajim SO (PO)
- **493885** (Gariyaband, 13): Baronda BO (BO); Beltukri BO (BO); Bhendri BO (BO); Champaran BO (BO); Darra BO (BO); Kareli BO (BO); Kirwai BO (BO); Nawagaon BO (BO); Parsada BO (BO); Patewa BO (BO); Rajim SO (PO); Semra BO (BO); Sursabandha BO (BO)
- **493992** (Gariyaband, 20): Akalwara BO (BO); Arand B.O (BO); Basin BO (BO); Belar BO (BO); Bijli B.O (BO); Binouri B.O (BO); Borsi BO (BO); Chhuiha B.O (BO); Deori BO (BO); Ganiyari B.O (BO); Jamgaon BO (BO); Kondkera BO (BO); Lachkera B.O (BO); Parsadakala BO (BO); Pasaud B.O (BO); Pendra BO (BO); Phingeshwar SO (PO); Sarkada B.O (BO); Sorid BO (BO); Tarighat BO (BO)
