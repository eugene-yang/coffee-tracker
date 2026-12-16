-- A person asked to read a bag's label again: when the new reading is done, a device applies it to
-- the bag's details (even a reviewed bag) and clears this
ALTER TABLE extraction ADD COLUMN reread_at TEXT;
