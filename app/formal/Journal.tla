---- MODULE Journal ----
CONSTANT EarlyPublish
VARIABLES memory, disk, offered, rejectedAddition
Events == {"lesson","observation"}
Init == /\ memory = {} /\ disk = {} /\ offered = {} /\ rejectedAddition = FALSE
Select(batch) == /\ offered' = batch /\ UNCHANGED <<memory,disk,rejectedAddition>>
Import(valid,writable) ==
    /\ disk' = IF valid /\ writable THEN memory \cup offered ELSE disk
    /\ memory' = IF valid /\ (EarlyPublish \/ writable) THEN memory \cup offered ELSE memory
    /\ rejectedAddition' = (~(valid /\ writable) /\ memory' # memory)
    /\ UNCHANGED offered
Next == (\E batch \in SUBSET Events : Select(batch)) \/ (\E valid,writable \in BOOLEAN: Import(valid,writable))
AtomicImport == ~rejectedAddition /\ disk = memory
====
