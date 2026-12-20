FROM migrate/migrate:v4.20.1
COPY auth-service/migrations/ /migrations/auth/
COPY restaurant-service/migrations/ /migrations/restaurant/
COPY booking-service/migrations/ /migrations/booking/
USER 65532:65532
