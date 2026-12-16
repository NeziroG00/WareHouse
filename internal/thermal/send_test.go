package thermal

import "testing"

func TestParseTarget(t *testing.T) {
	cases := []struct {
		in, kind, addr string
		bad            bool
	}{
		{"tcp:192.168.1.50", "tcp", "192.168.1.50:9100", false},
		{"tcp:192.168.1.50:9200", "tcp", "192.168.1.50:9200", false},
		{"  TCP: 10.0.0.7 ", "tcp", "10.0.0.7:9100", false},
		{"cups:POS-80", "cups", "POS-80", false},
		{"cups:-x", "", "", true},
		{"tcp:", "", "", true},
		{"tcp::9100", "", "", true},
		{"usb:abc", "", "", true},
		{"nothing", "", "", true},
	}
	for _, c := range cases {
		got, err := ParseTarget(c.in)
		if c.bad {
			if err == nil {
				t.Errorf("ParseTarget(%q): توقعت خطأ", c.in)
			}
			continue
		}
		if err != nil {
			t.Errorf("ParseTarget(%q): خطأ غير متوقع: %v", c.in, err)
			continue
		}
		if got.Kind != c.kind || got.Addr != c.addr {
			t.Errorf("ParseTarget(%q) = %+v، المتوقع %s %s", c.in, got, c.kind, c.addr)
		}
	}
}

func TestSendRejectsEmpty(t *testing.T) {
	if err := Send(Target{Kind: "tcp", Addr: "127.0.0.1:9"}, nil); err == nil {
		t.Error("توقعت خطأ عند إرسال بيانات فارغة")
	}
}
