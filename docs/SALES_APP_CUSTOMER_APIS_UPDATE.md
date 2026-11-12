# Sales Customer Create API

### Endpoint
- **URL:** `POST /api/sales/customers/create`
- **Method:** `POST`
- **Auth:** `Bearer <token>`
- **Content-Type:** `multipart/form-data`

---

### Payload Fields

#### Required Fields
| Key | Type | Description |
| :--- | :--- | :--- |
| `fullName` | String | Shop Name (e.g. `"Vaidehi Automobile"`) |
| `phone` | String | 10-digit Mobile Number (Unique) |
| `userId` | String | Customer User ID (no spaces) |

#### Optional Fields
| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `customerType` | String | `"Retailer"` | `"Retailer"` or `"Wholesaler"` |
| `address` | String | `${fullName}, ${city}` | Shop Address |
| `city` | String | Executive City | City Name |
| `contactPersonName` | String | `null` | Owner Name |
| `alternateNumber` | String | `null` | 10-digit Alternate Mobile Number |
| `mpin` | String | Last 4 digits of phone | 4-digit PIN for login |
| `email` | String | `null` | Email address |
| `aadhaarNumber` | String | `null` | 12-digit Aadhaar number |
| `shopPhoto` | File | `null` | Shop Photo |
| `image` | File | `null` | Profile Photo |
| `aadhaarFront` | File | `null` | Aadhaar Front Photo |
| `aadhaarBack` | File | `null` | Aadhaar Back Photo |

---

### Sample Request (Form-Data)

```text
fullName: Vaidehi Automobile
phone: 9881017979
userId: vaidehiwdh
customerType: Retailer
address: Shop No. 4, Wardha Road
city: Nagpur
contactPersonName: Amol Nandanwar
alternateNumber: 9876543210
mpin: 1234
email: amol@example.com
shopPhoto: <file>
```

---

### Responses

#### Success (`201 Created`)
```json
{
  "success": true,
  "message": "Customer created successfully and submitted for Admin Approval",
  "data": {
    "_id": "673324d49a7c3b2810a9cf11",
    "userId": "vaidehiwdh",
    "fullName": "Vaidehi Automobile",
    "contactPersonName": "Amol Nandanwar",
    "customerType": "Retailer",
    "phone": "9881017979",
    "alternateNumber": "9876543210",
    "email": "amol@example.com",
    "address": "Shop No. 4, Wardha Road",
    "city": "Nagpur",
    "image": null,
    "createdBy": "salesExecutive",
    "salesExecutiveId": "6724a1b2c3d4e5f6a7b8c9d0"
  }
}
```

#### Duplicate Mobile Number Error (`400 Bad Request`)
```json
{
  "success": false,
  "message": "Customer already exists with this mobile number"
}
```

#### Missing Mobile Number Error (`400 Bad Request`)
```json
{
  "success": false,
  "message": "Contact Person Number (Mobile Number) is required"
}
```

#### Invalid Mobile Number Error (`400 Bad Request`)
```json
{
  "success": false,
  "message": "Contact Person Number must be exactly 10 digits"
}
```
