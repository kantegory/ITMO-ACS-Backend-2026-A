package grpcserver

import (
	"strings"
	"testing"

	"google.golang.org/grpc/codes"
	"google.golang.org/grpc/status"

	pb "github.com/ZZISST/rental-property-service/internal/pb/propertypb"
)

func strPtr(s string) *string { return &s }

func TestCleanOptionalString(t *testing.T) {
	if cleanOptionalString(nil) != nil {
		t.Error("nil must stay nil")
	}
	if cleanOptionalString(strPtr("")) != nil {
		t.Error("empty string must become nil")
	}
	if v := cleanOptionalString(strPtr("Невский, 1")); v == nil || *v != "Невский, 1" {
		t.Error("non-empty value must be kept")
	}
}

func TestCleanTimeString(t *testing.T) {
	cases := []struct {
		in   *string
		keep bool
	}{
		{nil, false},
		{strPtr(""), false},
		{strPtr("14:00"), true},
		{strPtr("14:00:30"), true},
		{strPtr("2pm"), false},
		{strPtr("25:61"), false},
	}
	for _, c := range cases {
		got := cleanTimeString(c.in)
		if (got != nil) != c.keep {
			t.Errorf("cleanTimeString(%v) kept=%v, want %v", c.in, got != nil, c.keep)
		}
	}
}

func TestValidateCreateProperty(t *testing.T) {
	valid := &pb.CreatePropertyRequest{Title: "Квартира", Description: "2 комнаты", PropertyType: "apartment",
		PricePerNight: 4500, City: "Санкт-Петербург", MaxGuests: 2}
	if err := validateCreateProperty(valid); err != nil {
		t.Fatalf("valid request rejected: %v", err)
	}
	err := validateCreateProperty(&pb.CreatePropertyRequest{Title: "  "})
	if status.Code(err) != codes.InvalidArgument {
		t.Fatalf("expected InvalidArgument, got %v", err)
	}
	for _, f := range []string{"title", "description", "property_type", "city", "price_per_night", "max_guests"} {
		if !strings.Contains(err.Error(), f) {
			t.Errorf("message must mention %s: %v", f, err)
		}
	}
}

func TestTimeOfDay(t *testing.T) {
	cases := map[string]string{
		"0000-01-01T14:00:00Z": "14:00",
		"14:00:00":             "14:00",
		"12:30":                "12:30",
	}
	for in, want := range cases {
		v := in
		if got := timeOfDay(&v); got == nil || *got != want {
			t.Errorf("timeOfDay(%q) = %v, want %q", in, got, want)
		}
	}
	if timeOfDay(nil) != nil {
		t.Error("timeOfDay(nil) должен вернуть nil")
	}
}
