# Chhattisgarh PIN codes (2026-12-09)

Source: All India Pincode Directory (post offices with district, state and coordinates), Department of Posts, Government
of India, published on data.gov.in (https://www.data.gov.in/resource/all-india-pincode-directory-till-last-month).
Licence: Government Open Data License - India (GODL-India), which allows use and redistribution with attribution.
The file was read from a public GitHub mirror of that directory (dropdevrahul/pincodes-india, `pincode.csv`, 23.7 MB, last
push 2024-06-30) because the data.gov.in API key is rate limited; refresh from the official resource before relying on new
PIN codes.

Processing (`seed/cg-pincodes.json`, one object per PIN): rows with state CHHATTISGARH = 4,082 post offices in 274 PIN codes.
District = the most frequent district of the PIN's offices; centroid = median latitude and longitude of its offices that
fall inside Chhattisgarh's bounding box (17.7 to 24.2 N, 80.2 to 84.5 E), the district's median for the one PIN with none.
Hindi: the 28 district names in the directory (older boundaries, 28 not 33 districts) were translated by hand into
`districts[].hi`; post-office names have no Hindi source, so the area name of a remote PIN is its district.

PIN codes by district (directory names): Balod 8, Baloda Bazar 15, Balrampur 5, Bastar 7, Bemetara 6, Bijapur 5, Bilaspur 15,
Dantewada 5, Dhamtari 7, Durg 18, Gariyaband 8, Gaurela-Pendra-Marwahi 3, Janjgir-Champa 20, Jashpur 12, Kabirdham 4,
Kanker 13, Kondagaon 7, Korba 15, Korea 16, Mahasamund 8, Mungeli 4, Narayanpur 1, Raigarh 18, Raipur 25, Rajnandgaon 13,
Sukma 4, Surajpur 6, Surguja 6 (total 274).

Open points: the five newest districts of 2022 (Sakti, Manendragarh, Mohla-Manpur, Sarangarh-Bilaigarh,
Khairagarh-Chhuikhadan-Gandai) are not in this directory yet; PINs of those areas carry their old district's name.

## Completeness check (2026-12-10)

Founder: "its still missing a lot of pincodes bro". Re-checked against more sources (downloaded to a scratch folder, parsed
with Python in isolated mode):

| Source                                                                                                             | Licence    | Date              | Rows in 490001-497778                                | PINs         |
| ------------------------------------------------------------------------------------------------------------------ | ---------- | ----------------- | ---------------------------------------------------- | ------------ |
| sathishkvn1/AllIndiaPincodeDirectory `all-india-pincode-html-csv-Ver-2026.csv` (India Post directory, data.gov.in) | GODL-India | pushed 2026-07-06 | 4,770 (4,410 state CHHATTISGARH + 360 with state NA) | 280          |
| harsha1205/Pincode-India-CSV (same directory, identical rows)                                                      | CC0-1.0    | 2026-01-11        | 4,770                                                | 280          |
| code-kasha/bharat-post-dir `db.sqlite3` (India Post, "on or before June 2023")                                     | MIT        | 2026-09-26        | 3,431 (state spelled Chattisgarh)                    | 274          |
| api.postalpincode.in (live per-PIN lookup, India Post)                                                             | public     | 2026-12-10        | checked 7 PINs                                       | 494551 found |

The 2024 mirror used on 2026-12-09 filtered on state = CHHATTISGARH only, so it dropped rows whose state and district are
"NA" and missed PINs that the older snapshot lacked. The 2026 directory has 280 PINs in the Chhattisgarh range; our file had
274; the 2023 snapshot has 274 too (it lacks 494332, has 494551). Result: the real list is **281 PINs**, 7 were added
(add-only): 490004 NDC Bhilai Nagar (Durg), 491002 IIT Bhilai (Durg), 491443 Somni (Rajnandgaon), 494220 Hadeli/Mulnaar
(Kondagaon, 23 offices), 494551 Gamawada/Kumharras (Dantewada, from the 2023 snapshot and the live lookup, no coordinates
so the district's median is used, centroid "district"), 494662 Dhanora/Badgaon (Narayanpur, 38 offices), 495002 NDC Bilaspur
(Bilaspur). A row "NDC Bikaner" with PIN 334002 is a Rajasthan PIN mislabelled Raipur in the directory and was not added.
Every PIN in our earlier file is in the 2026 directory. District of 28 PINs differs between the file (older boundaries) and
the 2026 directory (which has NA or newer districts): left as is (area names are only a label). The ~281 figure matches the
state's real count; the five 2022 districts still carry the old district's name.
