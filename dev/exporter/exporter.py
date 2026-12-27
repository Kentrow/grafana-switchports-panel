"""Fake SNMP exporter of the dev stack: the IF-MIB and PoE metrics of an access switch and of a stack of three members,
named and labelled as snmp_exporter does with the modules if_mib and poe of the README. Some ports, and one uplink, go
down now and then."""
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Device, members of the stack.
SWITCHES = [("sw-access-01", 1), ("sw-stack-01", 3)]
UP, DOWN = 1, 2
# pethPsePortDetectionStatus.
SEARCHING, DELIVERING, FAULT = 2, 3, 4
START = time.time()


def interfaces(members):
    """ifIndex, ifName, ifDescr, ifAlias, speed in Mbit/s, physical connector, of each interface."""
    for m in range(1, members + 1):
        for n in range(1, 49):
            alias = f"Desk {n}" if n % 5 else ""
            yield 10000 + m * 100 + n, f"Gi{m}/0/{n}", f"GigabitEthernet{m}/0/{n}", alias, 1000, True
        for n in range(1, 5):
            alias = f"Uplink {n}" if n <= 2 else ""
            yield 10060 + m * 100 + n, f"Te{m}/1/{n}", f"TenGigabitEthernet{m}/1/{n}", alias, 10000, True
    yield 1, "Vl1", "Vlan1", "", 1000, False
    yield 5001, "Po1", "Port-channel1", "Uplinks", 20000, False


def state(index, alias, now):
    """Admin and operational status: a few ports shut, some free, one in nine and the uplinks flapping on cycles."""
    if index % 23 == 0:
        return DOWN, DOWN
    if alias == "" and index > 10000:
        return UP, DOWN
    if index % 9 == 0 or alias == "Uplink 2":
        return UP, DOWN if (now + index * 37) % 600 < 90 else UP
    return UP, UP


def poe(number, oper):
    """PoE state and power in mW of a copper port: one port in three feeds a device, and port 10 is in fault."""
    if number == 10:
        return FAULT, 0
    return (DELIVERING, 2500 + number * 550) if number % 3 == 1 and oper == UP else (SEARCHING, 0)


def metrics():
    now = time.time()
    series = {}
    for device, members in SWITCHES:
        for index, name, descr, alias, speed, physical in interfaces(members):
            labels = f'instance="{device}",ifIndex="{index}",ifName="{name}",ifDescr="{descr}",ifAlias="{alias}"'
            admin, oper = state(index, alias, now)
            load = (index * 7 % 90) / 100 if oper == UP else 0
            octets = int((now - START) * load * speed * 1e6 / 8)
            for metric, kind, value in (
                ("ifOperStatus", "gauge", oper),
                ("ifAdminStatus", "gauge", admin),
                ("ifHighSpeed", "gauge", speed if oper == UP else 0),
                ("ifConnectorPresent", "gauge", 1 if physical else 2),
                ("ifHCInOctets", "counter", octets),
                ("ifHCOutOctets", "counter", octets // 2),
            ):
                series.setdefault((metric, kind), []).append(f"{metric}{{{labels}}} {value}")
            if name.startswith("Gi"):
                # The PoE tables know the member and the number of a port, not its ifIndex.
                member, _, number = name[2:].split("/")
                labels = f'instance="{device}",pethPsePortGroupIndex="{member}",pethPsePortIndex="{number}"'
                detection, power = poe(int(number), oper)
                for metric, value in (("pethPsePortDetectionStatus", detection), ("cpeExtPsePortPwrConsumption", power)):
                    series.setdefault((metric, "gauge"), []).append(f"{metric}{{{labels}}} {value}")
    return "".join(f"# TYPE {m} {k}\n" + "\n".join(lines) + "\n" for (m, k), lines in series.items())


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        found = self.path == "/metrics"
        body = metrics().encode() if found else b""
        self.send_response(200 if found else 404)
        self.send_header("Content-Type", "text/plain; version=0.0.4")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("", 9105), Handler).serve_forever()
