REVOKE CREATE ON SCHEMA public FROM PUBLIC;

\getenv pass AUTH_PASSWORD
CREATE ROLE rental_auth LOGIN PASSWORD :'pass';
CREATE SCHEMA auth AUTHORIZATION rental_auth;
ALTER ROLE rental_auth IN DATABASE rental SET search_path TO auth, public;

\getenv pass PROPERTY_PASSWORD
CREATE ROLE rental_property LOGIN PASSWORD :'pass';
CREATE SCHEMA property AUTHORIZATION rental_property;
ALTER ROLE rental_property IN DATABASE rental SET search_path TO property, public;

\getenv pass BOOKING_PASSWORD
CREATE ROLE rental_booking LOGIN PASSWORD :'pass';
CREATE SCHEMA booking AUTHORIZATION rental_booking;
ALTER ROLE rental_booking IN DATABASE rental SET search_path TO booking, public;

\getenv pass ENGAGEMENT_PASSWORD
CREATE ROLE rental_engagement LOGIN PASSWORD :'pass';
CREATE SCHEMA engagement AUTHORIZATION rental_engagement;
ALTER ROLE rental_engagement IN DATABASE rental SET search_path TO engagement, public;
