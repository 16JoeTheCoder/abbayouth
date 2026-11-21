# PRODUCT.md

**Product.** abbayouthpluit.com, the web home of AbbaYouth XYZ (Abba Youth Pluit), a church youth community of teens and students in Pluit, North Jakarta.

**Surfaces and modes**
| Surface | Mode | Who | Success looks like |
|---|---|---|---|
| `/` community home | Persuade | Teens, students, parents, friends-of-friends on phones | They come on Sunday, sign up to serve, register for the event, or shop the drop. |
| `/ditl`, `/register`, `/p/…` | Persuade / Operate | Event guests | Registered in a minute; pass opens at the door. |
| `/shop` | Persuade | Community + guests | Ordered, paid by QRIS, picked up at church. |
| `/studio` | Operate | Non-technical designers, photographers, shop managers, admins | Change words, photos, music, stock and orders without fear of breaking anything. |
| `/scan` | Operate | Door and merch-table team | Fast, offline-tolerant scanning. |

**Voice.** Warm, plain, lowercase chrome; admin text exactly as typed. "a crowd, not an audience."

**Constraints.** Cloudflare only (Workers, D1, R2, Access). Issued pass links (`/p/<id>.<hmac>`) and printed QR codes must never break. No attendee or order data lost. Nothing in the studio can break a page. Mid-range Android on 4G is the baseline device. WCAG AA, 44px targets, reduced motion respected.
