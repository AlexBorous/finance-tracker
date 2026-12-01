package com.localfinance.tracker.ui

import java.math.BigDecimal
import java.text.NumberFormat
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

internal fun money(value: Long) = NumberFormat.getCurrencyInstance(Locale.forLanguageTag("el-GR")).format(BigDecimal.valueOf(value, 2))
internal fun moneyOrUnknown(value: Long?) = value?.let(::money) ?: "Not confirmed"
internal fun displayDate(value: String) = runCatching { LocalDate.parse(value).format(DateTimeFormatter.ofPattern("d MMM yyyy", Locale.getDefault())) }.getOrDefault(value)
internal fun displayInstant(value: String) = runCatching { Instant.parse(value).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("d MMM, HH:mm z", Locale.getDefault())) }.getOrDefault(value)
