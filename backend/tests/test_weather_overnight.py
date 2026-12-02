"""Opad trwający po północy: okres nie kończy się „o 23:59”, tylko prawdziwą godziną następnego dnia."""

from datetime import date, time

from app.services.weather import DayForecast, HourForecast


def _hour(h: int, rain: bool) -> HourForecast:
    return HourForecast(
        hour=time(h),
        temp_c=0,
        chance_of_rain=90 if rain else 0,
        will_it_rain=rain,
        precip_mm=1.0 if rain else 0.0,
        condition=None,
    )


def _evening_rain(next_day_rain_hours: int | None) -> DayForecast:
    forecast = DayForecast(day=date(2026, 12, 2), available=True, hours=[_hour(h, h >= 21) for h in range(24)])
    if next_day_rain_hours is not None:
        forecast.next_hours = [_hour(h, h < next_day_rain_hours) for h in range(24)]
    return forecast


def test_rain_continuing_after_midnight_gets_real_end():
    period = _evening_rain(3).to_dict()["bad_weather_periods"][-1]
    assert period == {"from": "21:00", "to": "23:59", "until": "03:00", "until_next_day": True}


def test_rain_stopping_at_midnight():
    period = _evening_rain(0).to_dict()["bad_weather_periods"][-1]
    assert period["until"] == "00:00"


def test_without_next_day_data_period_stays_within_day():
    period = _evening_rain(None).to_dict()["bad_weather_periods"][-1]
    assert period == {"from": "21:00", "to": "23:59"}
