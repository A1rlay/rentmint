-- The price of the thing being financed.
--
-- 0010 already added down_payment_centavos and annual_rate_percent, but the
-- asset's own value was never captured — which made the three figures a
-- financed buyer actually asks about impossible to show:
--
--   monto financiado         = precio - enganche
--   total a pagar            = número de pagos x monto por pago
--   costo del financiamiento = total a pagar - monto financiado
--
-- That last line is the one that matters: it states the cost of credit in
-- pesos rather than as a rate, which is what a buyer understands and what the
-- operator can defend. The stored rate remains display-only and never
-- generates a schedule.
--
-- Purely additive; no existing column or row changes.

ALTER TABLE "tenant" ADD COLUMN "asset_value_centavos" integer;
