----------------------------- MODULE NoteDraft -----------------------------
(* Autosave of one note: useNoteDraft, saveNote and useRenameNote in src/notes/notes.api.ts.
   Text is a version number: a higher one is newer.
   Fixed = FALSE is the code before the fix, TRUE the code after it. *)
EXTENDS Integers

CONSTANTS MaxEdits, WithRename, WithAgent, WithReopen, Fixed

VARIABLES
  srvT, srvB,     \* title and body on the server
  uiT, uiB,       \* open draft
  cacheT, cacheB, \* ["note", id] in React Query
  open, dirty,    \* editor mounted; debounce timer running
  pend,           \* text the server has not confirmed, or None
  save,           \* save request: None or [t, b, st]
  ren,            \* rename request: "none", "wait", "sent", "applied"
  fetch,          \* note request: NoFetch, Asked, or the body it read
  lastT, lastB    \* newest title and body the user wrote

NoFetch == -2
Asked == -1
vars == <<srvT, srvB, uiT, uiB, cacheT, cacheB, open, dirty, pend, save, ren, fetch, lastT, lastB>>
None == [t |-> -1, b |-> -1, st |-> "none"]

Init ==
  /\ srvT = 0 /\ srvB = 0 /\ uiT = 0 /\ uiB = 0 /\ cacheT = 0 /\ cacheB = 0 /\ lastT = 0 /\ lastB = 0
  /\ open = TRUE /\ dirty = FALSE /\ pend = None /\ save = None /\ ren = "none" /\ fetch = NoFetch

Type ==
  /\ open /\ lastB < MaxEdits
  /\ lastB' = lastB + 1
  \* What is typed extends what is on screen; over old text it loses the newer one.
  /\ uiB' = IF uiB = lastB THEN lastB + 1 ELSE -1
  /\ dirty' = TRUE
  /\ UNCHANGED <<srvT, srvB, uiT, cacheT, cacheB, open, pend, save, ren, fetch, lastT>>

Flushed == [t |-> uiT, b |-> uiB, st |-> "queued"]

Debounce ==
  /\ dirty /\ dirty' = FALSE
  /\ pend' = Flushed /\ cacheT' = uiT /\ cacheB' = uiB
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, open, save, ren, fetch, lastT, lastB>>

Send ==
  /\ save = None /\ pend.st = "queued"
  /\ Fixed => ren # "sent"
  /\ save' = [pend EXCEPT !.st = "sent"]
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, cacheT, cacheB, open, dirty, pend, ren, fetch, lastT, lastB>>

SaveLands ==
  /\ save.st = "sent"
  /\ srvT' = save.t /\ srvB' = save.b
  /\ save' = [save EXCEPT !.st = "applied"]
  /\ UNCHANGED <<uiT, uiB, cacheT, cacheB, open, dirty, pend, ren, fetch, lastT, lastB>>

SaveFails ==
  /\ save.st = "sent" /\ save' = None        \* Send tries again with the latest text
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, cacheT, cacheB, open, dirty, pend, ren, fetch, lastT, lastB>>

SaveAcks ==
  /\ save.st = "applied" /\ save' = None
  /\ LET latest == pend.b = save.b /\ pend.t = save.t IN
       /\ pend' = IF latest THEN None ELSE pend
       \* invalidateQueries only restarts the request of a mounted note.
       /\ fetch' = IF ~latest THEN fetch
                   ELSE IF open THEN Asked
                   ELSE IF Fixed THEN NoFetch ELSE fetch
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, cacheT, cacheB, open, dirty, ren, lastT, lastB>>

Rename ==
  /\ WithRename /\ ren = "none" /\ lastT = 0
  /\ lastT' = 1
  /\ ren' = IF Fixed THEN "wait" ELSE "sent"
  /\ uiT' = IF Fixed THEN 1 ELSE uiT          \* before: the draft learns it on success
  /\ cacheT' = IF Fixed THEN 1 ELSE cacheT
  /\ pend' = IF pend = None THEN None ELSE [pend EXCEPT !.t = 1]
  /\ UNCHANGED <<srvT, srvB, uiB, cacheB, open, dirty, save, fetch, lastB>>

\* Fixed: the rename waits for the save already on its way.
RenameSend ==
  /\ ren = "wait" /\ save = None /\ ren' = "sent"
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, cacheT, cacheB, open, dirty, pend, save, fetch, lastT, lastB>>

RenameLands ==
  /\ ren = "sent" /\ srvT' = 1 /\ ren' = "applied"
  /\ UNCHANGED <<srvB, uiT, uiB, cacheT, cacheB, open, dirty, pend, save, fetch, lastT, lastB>>

RenameAcks ==
  /\ ren = "applied" /\ ren' = "done" /\ cacheT' = 1
  /\ uiT' = IF open THEN 1 ELSE uiT
  /\ UNCHANGED <<srvT, srvB, uiB, cacheB, open, dirty, pend, save, fetch, lastT, lastB>>

\* The Agent writes something else (a habit, another note). Before: every open draft is dropped.
AgentElsewhere ==
  /\ WithAgent /\ open /\ ~Fixed
  /\ dirty' = FALSE /\ pend' = None /\ uiT' = srvT /\ uiB' = srvB /\ cacheT' = srvT /\ cacheB' = srvB
  /\ UNCHANGED <<srvT, srvB, open, save, ren, fetch, lastT, lastB>>

Close ==
  /\ WithReopen /\ open /\ open' = FALSE /\ dirty' = FALSE
  /\ pend' = IF dirty THEN Flushed ELSE pend
  /\ cacheT' = IF dirty THEN uiT ELSE cacheT
  /\ cacheB' = IF dirty THEN uiB ELSE cacheB
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, save, ren, fetch, lastT, lastB>>

\* The draft starts from the cache and ignores what the request brings later (ADR 0015).
Reopen ==
  /\ ~open /\ open' = TRUE /\ uiT' = cacheT /\ uiB' = cacheB
  /\ fetch' = IF fetch = NoFetch THEN Asked ELSE fetch
  /\ UNCHANGED <<srvT, srvB, cacheT, cacheB, dirty, pend, save, ren, lastT, lastB>>

FetchReads ==
  /\ fetch = Asked /\ fetch' = srvB
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, cacheT, cacheB, open, dirty, pend, save, ren, lastT, lastB>>

FetchDelivers ==
  /\ fetch >= 0 /\ fetch' = NoFetch
  /\ cacheB' = IF pend = None THEN fetch ELSE pend.b
  /\ UNCHANGED <<srvT, srvB, uiT, uiB, cacheT, open, dirty, pend, save, ren, lastT, lastB>>

Next == Type \/ Debounce \/ Send \/ SaveLands \/ SaveFails \/ SaveAcks
        \/ Rename \/ RenameSend \/ RenameLands \/ RenameAcks \/ AgentElsewhere
        \/ Close \/ Reopen \/ FetchReads \/ FetchDelivers

Spec == Init /\ [][Next]_vars

Quiet == ~dirty /\ pend = None /\ save = None /\ ren \in {"none", "done"}

\* With nothing left to send, the server holds the last thing the user wrote.
NothingLost == Quiet => srvB = lastB /\ srvT = lastT
\* What the user sees on an open note is never older than what they wrote.
ScreenIsNewest == open => uiB = lastB
=============================================================================
