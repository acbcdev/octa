----------------------------- MODULE HabitTaps -----------------------------
(* +1 taps on one habit: src/habits/habits.api.ts over src/core/lib/snapshot.ts.
   The server row is an absolute amount, so a write computed from a stale cache erases taps.
   Fixed = FALSE is the code before the fix, TRUE the code after it. *)
EXTENDS Integers, FiniteSets

CONSTANTS MaxTaps, Fixed

VARIABLES
  server,   \* amount stored in habit_log
  cache,    \* amount on screen
  muts,     \* id -> [st, val, prev]; st: wait, sent, applied, ok, failed
  n,        \* taps so far
  fetch     \* snapshot request: NoFetch, Asked, or the amount it read

NoFetch == -2
Asked == -1
vars == <<server, cache, muts, n, fetch>>

Live(m) == m.st \in {"wait", "sent", "applied"}
Active  == {i \in 1..n : Live(muts[i])}
Failed  == {i \in 1..n : muts[i].st = "failed"}

Init == server = 0 /\ cache = 0 /\ n = 0 /\ fetch = NoFetch
        /\ muts = [i \in 1..MaxTaps |-> [st |-> "none", val |-> 0, prev |-> 0]]

Tap ==
  /\ n < MaxTaps
  /\ n' = n + 1
  /\ cache' = cache + 1
  /\ muts' = [muts EXCEPT ![n + 1] =
       [st |-> IF Fixed THEN "wait" ELSE "sent", val |-> cache + 1, prev |-> cache]]
  /\ fetch' = NoFetch          \* onMutate cancels the refetch in flight
  /\ UNCHANGED server

\* Fixed: one write at a time, and the amount is computed when its turn comes.
Start(i) ==
  /\ Fixed /\ muts[i].st = "wait"
  /\ \A j \in Active : j >= i
  /\ muts' = [muts EXCEPT ![i].st = "sent",
                          ![i].val = cache - Cardinality({j \in Active : j > i})]
  /\ UNCHANGED <<server, cache, n, fetch>>

Land(i) ==
  /\ muts[i].st = "sent"
  /\ server' = muts[i].val
  /\ muts' = [muts EXCEPT ![i].st = "applied"]
  /\ UNCHANGED <<cache, n, fetch>>

\* The last write to settle asks for the snapshot again.
Reconcile(i) == IF Active = {i} THEN Asked ELSE fetch

Ack(i) ==
  /\ muts[i].st = "applied"
  /\ muts' = [muts EXCEPT ![i].st = "ok"]
  /\ fetch' = Reconcile(i)
  /\ UNCHANGED <<server, cache, n>>

Fail(i) ==
  /\ muts[i].st = "sent"
  /\ muts' = [muts EXCEPT ![i].st = "failed"]
  /\ cache' = IF Fixed THEN cache - 1 ELSE muts[i].prev
  /\ fetch' = Reconcile(i)
  /\ UNCHANGED <<server, n>>

\* Focus or reconnect also refetches. Fixed: not while a write is on its way.
Refetch ==
  /\ fetch = NoFetch
  /\ Fixed => Active = {}
  /\ fetch' = Asked
  /\ UNCHANGED <<server, cache, muts, n>>

Read    == fetch = Asked /\ fetch' = server /\ UNCHANGED <<server, cache, muts, n>>
Deliver == fetch >= 0 /\ cache' = fetch /\ fetch' = NoFetch /\ UNCHANGED <<server, muts, n>>

Next == Tap \/ Refetch \/ Read \/ Deliver
        \/ \E i \in 1..n : Start(i) \/ Land(i) \/ Ack(i) \/ Fail(i)

Spec == Init /\ [][Next]_vars

\* Every tap that was not reported as failed is on the server.
NoLostTap == Active = {} => server = n - Cardinality(Failed)
=============================================================================
