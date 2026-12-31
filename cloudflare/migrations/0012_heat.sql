-- One reading asks for 510 locations. Eight a day make 4,080 of the 10,000 that Open-Meteo allows for free.
INSERT OR IGNORE INTO sources(id,interval_s,max_age_s) VALUES ('heat',10800,86400);
