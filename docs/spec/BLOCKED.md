## T-021 — The done-when grep matches app/(app)/groups/not-found.tsx, which is not in the Files table
Spec line: 37
What I cannot do: make `grep -rln "app-card\|badge-\|app-title" "app/(app)/groups" ...` print nothing, because app/(app)/groups/not-found.tsx still uses app-card and app-title and the card does not list that file.
What I would need: either add app/(app)/groups/not-found.tsx to the Files table (EDIT: classes) or narrow the grep so it does not cover that file.
