# Fixtures

`updates.json` contains **synthetic** Telegram Bot API updates shaped exactly
like the objects `getUpdates` returns. They are not a recording from a real
account or a real chat. Names, chats, emails and phone numbers are invented;
phone numbers use the reserved 555 range and emails are documentation examples.

They are replayed through the same `service.ingestUpdate()` path the live
long-poller uses, so the allow-list, bounded queue, digest, redaction and
receipts are exercised — not bypassed by a test-only shortcut.

The fixture deliberately contains:

- a pinned work group (ordinary `message`),
- two pinned channels (`channel_post`),
- an unpinned DM (`chat_not_pinned`),
- an unpinned channel (`chat_not_pinned`),
- a photo-only channel post (`no_text`),
- a duplicate `update_id` (`duplicate_update`),
- an email and an international phone number, to demonstrate digest redaction.

`pins.json` is the demo allow-list. Replace the ids with your own after running
`npm run telegram:live` against a real bot.
