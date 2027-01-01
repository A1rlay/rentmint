## T-018 — The example customers for the sign-in side are not in the mock
Spec line: 28
What I cannot do: Build the `AuthSide` example data, because mock line 770 holds only `let empty=false;const demo=new Set();` and no 8 customers.
What I would need: The correct mock line (or the list of the 8 example customers) for `monthStrip` input, since the nearby line 769 is not what the card names.
