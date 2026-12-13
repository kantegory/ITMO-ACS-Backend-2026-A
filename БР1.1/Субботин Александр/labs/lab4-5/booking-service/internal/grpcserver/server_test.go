package grpcserver

import "testing"

func TestDateOnly(t *testing.T) {
	cases := map[string]string{
		"2027-03-10T00:00:00Z":      "2027-03-10",
		"2027-03-10T00:00:00+03:00": "2027-03-10",
		"2027-03-10":                "2027-03-10",
		"":                          "",
	}
	for in, want := range cases {
		if got := dateOnly(in); got != want {
			t.Errorf("dateOnly(%q) = %q, want %q", in, got, want)
		}
	}
}
