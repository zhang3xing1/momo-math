---- MODULE Allocation ----
EXTENDS FiniteSets, Naturals
CONSTANT LocalKeys
VARIABLES taught, seen, paper, seenAtIssue, readyAtIssue
Candidates == {"A","B","C"}
Family(q) == IF q = "C" THEN "other" ELSE "shared"
Keys(items) == {Family(q): q \in items}
Init == /\ taught = {} /\ seen = {} /\ paper = {} /\ seenAtIssue = {} /\ readyAtIssue = {}
Teach(methods) == /\ taught' = methods /\ UNCHANGED <<seen,paper,seenAtIssue,readyAtIssue>>
Expose(q) == /\ seen' = seen \cup {Family(q)} /\ UNCHANGED <<taught,paper,seenAtIssue,readyAtIssue>>
Issue(items) == /\ taught = {"prereq","target"} /\ Cardinality(items) = 2
                /\ (IF LocalKeys THEN Cardinality(items) ELSE Cardinality(Keys(items))) = 2
                /\ Keys(items) \cap seen = {} /\ paper = {}
                /\ seenAtIssue' = seen /\ readyAtIssue' = taught /\ paper' = items
                /\ seen' = seen \cup Keys(items) /\ UNCHANGED taught
Next == (\E methods \in SUBSET {"prereq","target"} : Teach(methods))
     \/ (\E candidate \in Candidates : Expose(candidate))
     \/ (\E items \in SUBSET Candidates : Issue(items))
ValidSnapshot == paper # {} => /\ Cardinality(Keys(paper)) = 2
                                /\ Keys(paper) \cap seenAtIssue = {}
                                /\ readyAtIssue = {"prereq","target"}
====
