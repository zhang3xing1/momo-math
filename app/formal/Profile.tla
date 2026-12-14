---- MODULE Profile ----
EXTENDS Naturals, Sequences, FiniteSets
VARIABLES papers, receipts, history, cached, response
vars == <<papers,receipts,history,cached,response>>
Requests == {"one","two"}
Choices == {"math","review"}
Init == /\ papers = <<>> /\ receipts = [key \in Requests |-> 0]
        /\ history = <<>> /\ cached = 0 /\ response = "none"
Generate(key,choice) ==
    /\ IF receipts[key] = 0
       THEN /\ papers' = Append(papers,<<key,choice>>)
            /\ receipts' = [receipts EXCEPT ![key] = Len(papers')]
            /\ response' = "issued"
       ELSE /\ UNCHANGED <<papers,receipts>>
            /\ response' = IF papers[receipts[key]][2] = choice THEN "replay" ELSE "conflict"
    /\ UNCHANGED <<history,cached>>
Read == /\ cached' = Len(history) /\ UNCHANGED <<papers,receipts,history,response>>
Save(expected,mark) ==
    /\ Len(papers) > 0
    /\ IF expected = Len(history) /\ Len(history) < 2
       THEN /\ history' = Append(history,<<expected,mark>>) /\ response' = "saved"
       ELSE /\ history' = history /\ response' = "conflict"
    /\ UNCHANGED <<papers,receipts,cached>>
Next == Read \/ (\E key \in Requests, choice \in Choices : Generate(key,choice))
     \/ (\E mark \in {"wrong","correct","clear"} : Save(cached,mark) \/ Save(Len(history),mark))
ExactlyOnce == /\ Len(papers) = Cardinality({key \in Requests: receipts[key] # 0})
               /\ \A idx \in 1..Len(papers): receipts[papers[idx][1]] = idx
OrderedCorrections == \A idx \in 1..Len(history): history[idx][1] = idx-1
PrefixPreserved == /\ \A idx \in 1..Len(papers): papers'[idx] = papers[idx]
                   /\ \A idx \in 1..Len(history): history'[idx] = history[idx]
Spec == Init /\ [][Next]_vars
Immutable == [][PrefixPreserved]_vars
====
