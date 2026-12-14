---- MODULE ResultEditor ----
EXTENDS Naturals
VARIABLES version, base, edits, stale, page
Init == /\ version = 0 /\ base = 0 /\ edits = FALSE /\ stale = FALSE /\ page = "results"
Edit == /\ page = "results" /\ edits' = TRUE /\ UNCHANGED <<version,base,stale,page>>
Remote == /\ version < 2 /\ version' = version + 1 /\ UNCHANGED <<base,edits,stale,page>>
Save == /\ edits
        /\ IF base # version THEN /\ stale' = TRUE /\ UNCHANGED <<version,base,edits>>
           ELSE /\ version < 2 /\ version' = version+1 /\ base' = version' /\ edits' = FALSE /\ stale' = FALSE
        /\ UNCHANGED page
Reload(consent) == /\ page = "results" /\ (~edits \/ consent) /\ base' = version /\ edits' = FALSE /\ stale' = FALSE
                   /\ UNCHANGED <<version,page>>
Navigate == /\ ~edits /\ page' \in {"results","other"} /\ base' = version
            /\ UNCHANGED <<version,edits,stale>>
Next == Edit \/ Remote \/ Save \/ Navigate \/ (\E consent \in BOOLEAN: Reload(consent))
ConflictKeepsDraft == stale => (edits /\ base < version /\ page = "results")
RecoveryAvailable == stale => ENABLED Reload(TRUE)
====
