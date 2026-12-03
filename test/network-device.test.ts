import assert from 'node:assert/strict'
import test from 'node:test'
import semver, { Range, SemVer } from 'semver'
import {
  getDestination,
  parseDevicectlDevices,
  parseXctraceDevices,
  selectPhysicalDevice,
} from '../src/lib'
import type { DevicectlOutput, PhysicalDevice } from '../src/lib'

void test('parseDevicectlDevices filters simulators, unpaired, unavailable, and sameMachine entries', () => {
  const output: DevicectlOutput = {
    result: {
      devices: [
        {
          identifier: 'core-sim',
          hardwareProperties: {
            reality: 'simulated',
            platform: 'iOS',
            udid: 'SIM-UDID',
          },
          deviceProperties: { name: 'iPhone Sim', osVersionNumber: '17.4' },
          connectionProperties: {
            pairingState: 'paired',
            transportType: 'localNetwork',
            tunnelState: 'connected',
          },
        },
        {
          identifier: 'core-unpaired',
          hardwareProperties: {
            reality: 'physical',
            platform: 'iOS',
            udid: 'UNPAIRED-UDID',
          },
          deviceProperties: { name: 'Unpaired', osVersionNumber: '17.4' },
          connectionProperties: {
            pairingState: 'unpaired',
            transportType: 'localNetwork',
            tunnelState: 'connected',
          },
        },
        {
          identifier: 'core-unavailable',
          hardwareProperties: {
            reality: 'physical',
            platform: 'iOS',
            udid: 'UNAVAIL-UDID',
          },
          deviceProperties: { name: 'Offline iPhone', osVersionNumber: '18.2' },
          connectionProperties: {
            pairingState: 'paired',
            transportType: 'localNetwork',
            tunnelState: 'unavailable',
          },
        },
        {
          identifier: 'core-same-machine',
          hardwareProperties: {
            reality: 'physical',
            platform: 'visionOS',
            udid: 'LOCAL-MAC',
          },
          deviceProperties: { name: 'My Mac', osVersionNumber: '2.0' },
          connectionProperties: {
            pairingState: 'paired',
            transportType: 'sameMachine',
            tunnelState: 'connected',
          },
        },
        {
          identifier: 'core-nested-xros',
          properties: {
            hardware: {
              reality: 'physical',
              platform: 'xrOS',
              udid: 'VISION-UDID',
            },
            device: {
              name: 'Apple Vision Pro',
              osVersion: { operatingSystemVersion: '2.1.0' },
            },
            connection: {
              pairingState: 'paired',
              transportType: 'localNetwork',
              tunnelState: 'connected',
            },
          },
        },
        {
          identifier: 'core-wifi-iphone',
          hardwareProperties: {
            reality: 'physical',
            platform: 'iOS',
            udid: 'WIFI-UDID',
          },
          deviceProperties: {
            name: 'Wi-Fi iPhone',
            osVersionNumber: '18.1.1',
          },
          connectionProperties: {
            pairingState: 'paired',
            transportType: 'localNetwork',
            tunnelState: 'connected',
          },
        },
      ],
    },
  }

  const devices = parseDevicectlDevices(output)
  assert.equal(devices.length, 2)

  assert.equal(devices[0].id, 'VISION-UDID')
  assert.equal(devices[0].coreDeviceId, 'core-nested-xros')
  assert.equal(devices[0].platform, 'visionOS')
  assert.equal(devices[0].version?.version, '2.1.0')

  assert.equal(devices[1].id, 'WIFI-UDID')
  assert.equal(devices[1].name, 'Wi-Fi iPhone')
  assert.equal(devices[1].platform, 'iOS')
  assert.equal(devices[1].transport, 'localNetwork')
  assert.equal(devices[1].version?.version, '18.1.1')
})

void test('selectPhysicalDevice picks localNetwork device for device=network and prefers wired for device=any', () => {
  const wired: PhysicalDevice = {
    id: 'WIRED-1',
    name: 'Wired iPhone',
    platform: 'iOS',
    version: semver.coerce('17.5') ?? undefined,
    transport: 'wired',
    tunnelState: 'connected',
  }
  const networkOld: PhysicalDevice = {
    id: 'NET-1',
    coreDeviceId: 'CORE-NET-1',
    name: 'Wi-Fi iPhone Old',
    platform: 'iOS',
    version: semver.coerce('17.6') ?? undefined,
    transport: 'localNetwork',
    tunnelState: 'connected',
  }
  const networkNew: PhysicalDevice = {
    id: 'NET-2',
    coreDeviceId: 'CORE-NET-2',
    name: 'Wi-Fi iPhone New',
    platform: 'iOS',
    version: semver.coerce('18.1') ?? undefined,
    transport: 'localNetwork',
    tunnelState: 'connected',
  }
  const tv: PhysicalDevice = {
    id: 'TV-1',
    name: 'Apple TV',
    platform: 'tvOS',
    version: semver.coerce('18.2') ?? undefined,
    transport: 'localNetwork',
    tunnelState: 'connected',
  }

  const all = [wired, networkOld, networkNew, tv]

  assert.equal(
    selectPhysicalDevice(all, { device: 'network', platform: 'iOS' })?.id,
    'NET-2'
  )
  assert.equal(selectPhysicalDevice(all, { device: 'network' })?.id, 'NET-2')
  assert.equal(
    selectPhysicalDevice(all, {
      device: 'network',
      platform: 'iOS',
      platformVersion: new Range('^17'),
    })?.id,
    'NET-1'
  )
  assert.equal(
    selectPhysicalDevice([wired], { device: 'network', platform: 'iOS' }),
    undefined
  )

  assert.equal(
    selectPhysicalDevice(all, { device: 'any', platform: 'iOS' })?.id,
    'WIRED-1'
  )
  assert.equal(selectPhysicalDevice(all, { device: 'core-net-1' })?.id, 'NET-1')
  assert.equal(
    selectPhysicalDevice(all, { device: 'wi-fi iphone old' })?.id,
    'NET-1'
  )
})

void test('parseXctraceDevices parses only physical devices in == Devices ==', () => {
  const sample = `
== Devices ==
My iPhone (16.4.1) (00008110-001A2B3C4D5E001E)

== Simulators ==
iPhone 15 (17.4) (11111111-2222-3333-4444-555555555555)
`
  const devices = parseXctraceDevices(sample, 'iOS')
  assert.equal(devices.length, 1)
  assert.deepEqual(
    {
      id: devices[0].id,
      name: devices[0].name,
      platform: devices[0].platform,
      version: devices[0].version?.version,
    },
    {
      id: '00008110-001A2B3C4D5E001E',
      name: 'My iPhone',
      platform: 'iOS',
      version: '16.4.1',
    }
  )
})

void test('getDestination handles explicit destination and validates device platform/Xcode constraints', async () => {
  const xcode16 = new SemVer('16.0.0')
  const xcode14 = new SemVer('14.3.0')

  assert.deepEqual(
    await getDestination(
      xcode16,
      'iOS',
      undefined,
      'network',
      'platform=iOS,id=CUSTOM-UDID'
    ),
    ['-destination', 'platform=iOS,id=CUSTOM-UDID']
  )

  await assert.rejects(
    () => getDestination(xcode16, 'macOS', undefined, 'network'),
    /not supported for platform: macOS/
  )

  await assert.rejects(
    () => getDestination(xcode14, 'iOS', undefined, 'network'),
    /requires Xcode 15 or later/
  )
})
