---- MODULE RoomGate ----
EXTENDS Naturals
VARIABLES life, joined, teaching, diagnostic, current, mode, support, maximum, last
Roles == {"teacher","learner","visitor"}
Questions == {"lesson","diagnostic","exercise"}
state == <<life,joined,teaching,diagnostic,current,mode,support,maximum,last>>
Ready == teaching \/ diagnostic
Init == /\ life = "absent" /\ joined = FALSE /\ teaching = FALSE /\ diagnostic = FALSE /\ current = "lesson"
        /\ mode = "teach" /\ support = 0 /\ maximum = [q \in Questions |-> 0] /\ last = <<0,0>>
Create == /\ life = "absent" /\ life' = "open"
          /\ UNCHANGED <<joined,teaching,diagnostic,current,mode,support,maximum,last>>
Join == /\ joined' = TRUE /\ UNCHANGED <<life,teaching,diagnostic,current,mode,support,maximum,last>>
Journal == /\ (\/ /\ teaching' = TRUE /\ UNCHANGED diagnostic
               \/ /\ current = "diagnostic" /\ diagnostic' \in BOOLEAN /\ UNCHANGED teaching)
           /\ UNCHANGED <<life,joined,current,mode,support,maximum,last>>
Switch(target) == /\ target # current /\ (target = "exercise" => Ready)
                  /\ current' = target /\ mode' = IF target = "lesson" THEN "teach" ELSE "practice"
                  /\ support' = 0 /\ UNCHANGED <<life,joined,teaching,diagnostic,maximum,last>>
Practice == /\ Ready \/ current = "diagnostic"
            /\ mode' = "practice" /\ support' = IF mode = "teach" THEN 0 ELSE support
            /\ UNCHANGED <<life,joined,teaching,diagnostic,current,maximum,last>>
TeachMode == /\ mode' = "teach" /\ UNCHANGED <<life,joined,teaching,diagnostic,current,support,maximum,last>>
Show(amount) == /\ support' = amount
                /\ maximum' = [maximum EXCEPT ![current] = IF @ > amount THEN @ ELSE amount]
                /\ UNCHANGED <<life,joined,teaching,diagnostic,current,mode,last>>
Respond == /\ last' = <<support,maximum[current]>>
           /\ UNCHANGED <<life,joined,teaching,diagnostic,current,mode,support,maximum>>
Remove == /\ life' = "deleted" /\ UNCHANGED <<joined,teaching,diagnostic,current,mode,support,maximum,last>>
Command(role) == /\ life = "open"
                 /\ \/ /\ role = "teacher" /\ (Journal \/ Remove \/ Practice \/ TeachMode
                           \/ (\E amount \in 0..2 : Show(amount)) \/ (\E target \in Questions : Switch(target)))
                    \/ /\ role = "visitor" /\ Join
                    \/ /\ role = "learner" /\ joined /\ Respond
Next == Create \/ (\E role \in Roles: Command(role)) \/ UNCHANGED state
Gate == (current = "exercise" \/ (mode = "practice" /\ current # "diagnostic")) => Ready
HonestSupport == support <= maximum[current] /\ last[1] <= last[2]
====
