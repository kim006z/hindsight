# Installing Hindsight (judges)

Hindsight is a Forge app shared through an Atlassian installation link. Installing
it takes about thirty seconds and needs a Jira Cloud site where you are an admin.
Free plans work.

## Install

1. Open the installation link:
   <https://tinyurl.com/2dqj2da8>
2. Sign in to Atlassian if you are not already.
3. Pick the Jira site to install into and press **Get app**.
4. Accept the three scopes:

   | Scope | Why |
   | --- | --- |
   | `read:jira-work` | read issues, descriptions, comments and links |
   | `write:jira-work` | the two explicit actions: link as duplicate, post context note |
   | `storage:app` | the ten-minute project snapshot cache |

No configuration, API keys or external accounts are needed.

## Use it

- **Issue panel** — open any issue, click the apps icon at the top right of the
  issue and choose **Hindsight**. An issue with some history shows prior
  decisions and prior art; an issue with none shows the empty state.
- **Project page** — open a project and choose **Hindsight** in the project
  navigation for the decision ledger, duplicate clusters, knowledge map and
  context gaps.
- **Empty project?** Press **View sample data** on the project page. The same
  engine runs over a bundled 23-issue payments project and nothing is written
  into your Jira.

## Uninstall

Site administration → Apps → Manage apps → Hindsight → Uninstall. The Forge KVS
cache is removed with the installation.

## Raw installation link

The link above is a short alias for the Atlassian installation URL. The raw URL,
tied to the current production deployment, is:

```
https://developer.atlassian.com/console/install/f401247e-485e-4962-9766-20ae2817c24e?signature=AYABeLR4w2NM4nV4uS6HITwehk4AAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucBCktXCtNDTQCYljkChQH6tAAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDHFmcAwpxw7g56uMngIBEIA7Jqds3iNvACdD8tgxgAqrkPGq2yxvK9HPuUaTo0ogUd4n7NNiyR6E9smA38Myf4RMOWs3B1ntNDL7wP0AB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgEXjLBJ5%2B35YTHRik%2Fqq3L7AAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMRJ0F6s%2FcZr3pMAvtAgEQgDsYQOvsd8o4rjvDRO4D8BUrNixAL45U44ecog6BMybDICGZ5bodTaC%2FVaeaVWfNzwlOf0kcJQsI8N2SPQAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAdJSqs%2FtTkiDwsqevoS5oLAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAyH%2FIqzW8NnpxkZEOgCARCAO9jgZe62lH9T8Cd0MsPx4GQLHvug%2FDvuN6Qhe9PIj8c4ICdzOOv%2FpEkAASkpfE9Zd%2B2aLP71XuuzMxwUAgAAAAAMAAAQAAAAAAAAAAAAAAAAANf0o8zdjY93hZDUBXhcGF%2F%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADKgl2aU6QmwefBVD6or65O3PtWZOjPdGe2Xf5HQOlfFUmDz34laHMv5eGTUrLblNREWWRYYPeWpTsU9Rbo0BWIz%2Fl0%3D&product=jira
```

If the link has expired (Atlassian signs them against a deployment), the current
one is always on the app's distribution page in the developer console for
`ari:cloud:ecosystem::app/f401247e-485e-4962-9766-20ae2817c24e`.
