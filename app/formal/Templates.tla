---- MODULE Templates ----
EXTENDS Naturals
VARIABLES template, revision, cached, papers, preview, stock, failedWrite
Options == {"one","two"}
Init == /\ template = "none" /\ revision = 0 /\ cached = 0 /\ papers = {}
        /\ preview = "none" /\ stock = Options /\ failedWrite = FALSE
Create(choice) == /\ revision = 0 /\ template' = choice /\ revision' = 1
                  /\ UNCHANGED <<cached,papers,preview,stock,failedWrite>>
Read == /\ cached' = revision /\ UNCHANGED <<template,revision,papers,preview,stock,failedWrite>>
Update(choice) == /\ template # "none" /\ revision < 3
                  /\ IF cached = revision THEN /\ template' = choice /\ revision' = revision+1
                                              ELSE /\ UNCHANGED <<revision,template>>
                  /\ failedWrite' = (cached # revision /\ template' # template)
                  /\ UNCHANGED <<cached,papers,preview,stock>>
Remove == /\ template # "none" /\ template' = "none" /\ revision' = 4
          /\ UNCHANGED <<cached,papers,preview,stock,failedWrite>>
Load == /\ template # "none" /\ preview' = template
        /\ UNCHANGED <<template,revision,cached,papers,stock,failedWrite>>
Expose(choice) == /\ stock' = stock \ {choice} /\ UNCHANGED <<template,revision,cached,papers,preview,failedWrite>>
Issue == /\ preview \in stock /\ papers' = papers \cup {preview} /\ stock' = stock \ {preview}
         /\ UNCHANGED <<template,revision,cached,preview,failedWrite>>
Next == Read \/ Load \/ Remove \/ Issue \/ (\E choice \in Options : Create(choice) \/ Update(choice) \/ Expose(choice))
Versioned == ~failedWrite /\ (template = "none" <=> revision \in {0,4})
IssuedNotFresh == papers \cap stock = {}
vars == <<template,revision,cached,papers,preview,stock,failedWrite>>
Spec == Init /\ [][Next]_vars
Frozen == [][papers \subseteq papers']_vars
====
