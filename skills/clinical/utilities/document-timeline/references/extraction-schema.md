# Extraction schema (one document per call)

```json
{
  "docType": "protocol | icf-master | icf-site | irb-form | activation register | notice | plan | other",
  "title": "as printed",
  "family": "protocol",
  "version": "v2.0",
  "studyId": "as printed or omitted",
  "siteId": "as printed (site-specific documents) or omitted",
  "issuer": "as printed or omitted",
  "facts": [
    {
      "family": "protocol",
      "version": "v2.0",
      "siteId": "omit for study-level facts",
      "role": "created | registered | submitted | received | approved | effective | site_implemented",
      "value": "2032-06-21 or 2032-06-21T08:00+09:00 (ISO 8601; date-only when no time is stated)",
      "status": "confirmed | interpretation",
      "location": "p.3, section 2 / table row / sheet!cell",
      "quote": "short exact quote from the text that contains the date"
    }
  ]
}
```
Omit anything the text does not state. No commentary outside the JSON.
