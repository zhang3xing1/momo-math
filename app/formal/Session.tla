---- MODULE Session ----
EXTENDS Naturals
CONSTANT GuardEpoch
VARIABLES epoch, active, pending, visible, draft
Init == /\ epoch = 0 /\ active = FALSE /\ pending = {} /\ visible = 0 /\ draft = 0
Enter == /\ epoch < 3 /\ epoch' = epoch+1 /\ active' = TRUE /\ visible' = epoch' /\ draft' = 0 /\ UNCHANGED pending
Leave == /\ active /\ active' = FALSE /\ visible' = 0 /\ draft' = 0 /\ UNCHANGED <<epoch,pending>>
Send == /\ active /\ pending' = pending \cup {epoch} /\ UNCHANGED <<epoch,active,visible,draft>>
Edit == /\ active /\ draft' = epoch /\ UNCHANGED <<epoch,active,pending,visible>>
Deliver(owner) == /\ pending' = pending \ {owner}
                  /\ visible' = IF ~GuardEpoch \/ (active /\ epoch = owner) THEN owner ELSE visible
                  /\ UNCHANGED <<epoch,active,draft>>
Next == Enter \/ Leave \/ Send \/ Edit \/ (\E owner \in pending: Deliver(owner))
     \/ (~active /\ epoch = 3 /\ pending = {} /\ UNCHANGED <<epoch,active,pending,visible,draft>>)
Isolation == /\ visible = (IF active THEN epoch ELSE 0) /\ draft \in {0,visible}
====
