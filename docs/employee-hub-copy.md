# Copying the old Employee Hub

Settings → Employee Hub → **Copy the Old Hub** brings over everything from the old hub (a page on Claude). It's for the
switch-over only, and can be taken out of the app afterwards.

1. Someone with Editor access to the old page reads its data into a file. The file holds names and stays on that
   computer: **never in this repository, which is public**.
2. Everyone in the old hub needs to be in Manage Team, and every truck needs to be a vehicle with its driver. Add what's
   missing first.
3. Choose the file. Check who is who, whose truck is which, and which office the company tools go to. Anything set to
   "Leave out" is counted in red.
4. Read "Worth checking", then press Copy. Compare the counts with the old hub.

Nothing in Stone Systems is changed or deleted, except that vehicles without a tool prefix get one. Every old record
always gets the same id here, so copying again only adds what isn't here yet. Something that was copied and then deleted
here does come back when copying again.

## The file

`{"format":"old-employee-hub", "people", "names", "company", "checkouts", "autoTasks", "shared", "lists"}`

- `people`, `company`, `checkouts` and `shared` (the old `stock`) are the documents of those collections, each with its `id`.
- `autoTasks` is `items` of `config/teamTasks`.
- `names` is each person's Claude name by id. Everyone mentioned anywhere gets a row on the page, also people who were
  taken off the old team, so give their names too if they're known.
- `lists` has for each person's id `tasks`, `stock`, `tools` and `requests`.

`lib/old-hub.ts` says what each becomes.
