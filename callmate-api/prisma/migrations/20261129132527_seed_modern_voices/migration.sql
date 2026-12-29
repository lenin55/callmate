-- Ensure all 8 modern Indian voices exist in VoiceConfig (idempotent for live Neon DB)
INSERT INTO "VoiceConfig" ("id", "name", "desc", "enabled", "languages") VALUES
  ('diya', 'Diya', 'Warm · natural pace', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[]),
  ('arjun', 'Arjun', 'Calm · steady', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[]),
  ('rhea', 'Rhea', 'Bright · quick', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[]),
  ('kabir', 'Kabir', 'Crisp · friendly', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[]),
  ('ananya', 'Ananya', 'Polished · executive', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[]),
  ('dev', 'Dev', 'Deep · composed', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[]),
  ('tara', 'Tara', 'Energetic · upbeat', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[]),
  ('aditya', 'Aditya', 'Rich · formal', true, ARRAY['en','ta','hi','te','ml','kn','bn','mr']::TEXT[])
ON CONFLICT ("id") DO UPDATE SET
  "name" = EXCLUDED."name",
  "desc" = EXCLUDED."desc";

-- Ensure starter solopreneur playbooks exist in production (idempotent)
INSERT INTO "Playbook" (
  "id", "slug", "title", "category", "description", "goalTemplate", "defaultPlan",
  "suggestedCategory", "defaultLanguage", "badge", "active", "sortOrder", "usageCount",
  "createdAt", "updatedAt"
) VALUES
  (
    'pb_payment_follow_up', 'payment-follow-up', 'Payment Follow-Up', 'Finance',
    'Politely check on pending invoices, UPI/NEFT dates, and GST receipt details.',
    'Politely follow up on the pending invoice payment date and confirm if they need the GST copy re-shared.',
    '["Confirm invoice number","Ask expected payment date","Offer to re-share GST copy"]'::jsonb,
    'CLIENT', 'auto', 'Popular', true, 1, 0, NOW(), NOW()
  ),
  (
    'pb_appointment_confirm', 'appointment-confirmation', 'Appointment Confirmation', 'Schedule',
    'Confirm today''s or tomorrow''s meeting, clinic slot, or studio visit.',
    'Confirm our upcoming appointment slot and ask if they need directions or any prep details.',
    '["Confirm date and time","Check if rescheduling is needed","Confirm location or link"]'::jsonb,
    'LEAD', 'auto', 'Quick', true, 2, 0, NOW(), NOW()
  ),
  (
    'pb_vendor_quote', 'vendor-quote-check', 'Vendor Quote & Stock', 'Procurement',
    'Ask suppliers for unit pricing, minimum order quantity, and dispatch ETA.',
    'Check current stock availability, unit price quote, and earliest dispatch date for our next order.',
    '["Ask stock availability","Confirm unit price & GST","Ask earliest dispatch ETA"]'::jsonb,
    'VENDOR', 'auto', null, true, 3, 0, NOW(), NOW()
  ),
  (
    'pb_client_reschedule', 'client-reschedule', 'Client Reschedule', 'Schedule',
    'Politely move a call or visit to a better slot and offer two clear options.',
    'Apologize for the schedule change and ask whether tomorrow morning or afternoon works better to reschedule.',
    '["Explain schedule change politely","Offer two alternative slots","Confirm preferred time"]'::jsonb,
    'CLIENT', 'auto', null, true, 4, 0, NOW(), NOW()
  ),
  (
    'pb_delivery_check', 'delivery-check', 'Delivery & Dispatch Check', 'Logistics',
    'Check courier status, rider arrival time, or gate drop-off instructions.',
    'Check the current delivery status, expected arrival window, and confirm gate drop-off if needed.',
    '["Ask current delivery ETA","Confirm order or tracking ID","Share gate drop-off note"]'::jsonb,
    'VENDOR', 'auto', null, true, 5, 0, NOW(), NOW()
  )
ON CONFLICT ("slug") DO NOTHING;
