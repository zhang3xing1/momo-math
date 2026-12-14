---- MODULE Classroom ----
EXTENDS Naturals
CONSTANT OldRules
VARIABLES current, displayed, helped, visited, ledger, reply, asked, falseFresh
Questions == {1,2}
Payloads == Questions \X {"first", "edited"}
Init == /\ current = 1 /\ displayed = {1} /\ helped = {} /\ visited = {1}
        /\ ledger = {} /\ reply = "none" /\ asked = <<1,"first">> /\ falseFresh = FALSE
Switch(target) == /\ current' = target /\ displayed' = displayed \cup {target}
                  /\ visited' = visited \cup {target}
                  /\ UNCHANGED <<helped,ledger,reply,asked,falseFresh>>
Help == /\ helped' = helped \cup {current}
        /\ UNCHANGED <<current,displayed,visited,ledger,reply,asked,falseFresh>>
Submit(payload) ==
    /\ asked' = payload
    /\ IF ledger = {} /\ payload[1] = current
       THEN /\ ledger' = {payload} /\ reply' = "created"
       ELSE /\ ledger' = ledger
            /\ reply' = IF OldRules THEN
                           IF payload[1] = current /\ ledger # {} THEN "replay" ELSE "reject"
                        ELSE IF payload \in ledger THEN "replay" ELSE "reject"
    /\ UNCHANGED <<current,displayed,helped,visited,falseFresh>>
Avoid(target) == /\ target # current
                 /\ target \notin (IF OldRules THEN helped ELSE displayed)
                 /\ target \notin {p[1]: p \in ledger}
                 /\ falseFresh' = (target \in visited)
                 /\ UNCHANGED <<current,displayed,helped,visited,ledger,asked,reply>>
Next == Help \/ (\E target \in Questions : Switch(target) \/ Avoid(target))
             \/ (\E payload \in Payloads : Submit(payload))
HonestAck == reply \in {"created","replay"} => asked \in ledger
RetryRecognized == asked \in ledger => reply # "reject"
NoFalseFresh == ~falseFresh
====
