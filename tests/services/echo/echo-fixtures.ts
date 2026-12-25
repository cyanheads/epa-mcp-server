/**
 * @fileoverview ECHO response bodies captured from echodata.epa.gov on 2026-10-16 (the SDWIS
 * get_dfr and sdw_rest_services bodies, the NUCOR facility search, the 110015969941 NAICS
 * section, and the case search rows and case reports on 2026-11-01; the effluent, RCRA, CAA, and
 * Permits[] excerpts at the end on 2026-11-16) and trimmed to the sections
 * EchoService reads (get_dfr keeps the first rows of each inspection history statute and two
 * TRIHistory years; a case report keeps the first rows of the sections it leaves out; every kept
 * value is verbatim).
 * @module tests/services/echo/echo-fixtures
 */

/**
 * `dfr_rest_services.get_dfr?p_id=110017848105` — air, water, RCRA, and TRI; formal actions and CWA
 * significant noncompliance. Each Permits[] entry's Universe and ExpDate are the 2026-11-16 capture's.
 */
export const DFR_BOEING_110017848105 = {
  Results: {
    Message: 'Success',
    RegistryID: '110017848105',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110017848105',
        FacilityName: 'BOEING NORTH BOEING FIELD',
        FacilityStreet: '7500 E MARGINAL WAY S',
        FacilityCity: 'SEATTLE',
        FacilityState: 'WA',
        FacilityZip: '98108',
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
        Latitude: '47.531169',
        Longitude: '-122.310812',
      },
      {
        EPASystem: 'ICIS',
        Statute: '',
        SourceID: '600019551',
        FacilityCountyName: 'King County',
        FacilityFipsCode: '53033',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
      },
      {
        EPASystem: 'ICIS',
        Statute: '',
        SourceID: '39469',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
      },
      {
        EPASystem: 'ICIS-Air',
        Statute: 'CAA',
        SourceID: 'WAPSC0005303321147',
        FacilityStatus: 'Operating',
        Universe: 'Major Emissions',
        ExpDate: null,
      },
      {
        EPASystem: 'ICIS-Air',
        Statute: 'CAA',
        SourceID: 'WAPSC0005303300156',
        FacilityStatus: 'Permanently Closed',
        Universe: 'Major Emissions',
        ExpDate: null,
      },
      {
        EPASystem: 'ICIS-Air',
        Statute: 'CAA',
        SourceID: 'WAPSC0005303329499',
        FacilityStatus: 'Permanently Closed',
        Universe: 'Minor Emissions',
        ExpDate: null,
      },
      {
        EPASystem: 'CEDRI',
        Statute: 'CAA',
        SourceID: 'CEDRI125271',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
      },
      {
        EPASystem: 'EIS',
        Statute: 'CAA',
        SourceID: '11593711',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR304380',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2020',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR012502',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2015',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR000482',
        FacilityStatus: 'Effective',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2029',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR127234',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2015',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR315626',
        FacilityStatus: 'Effective',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2030',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR314396',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2030',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR125956',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2015',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR126089',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2015',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR000226',
        FacilityStatus: 'Effective',
        Universe: 'Non-Major: General Permit Covered Facility',
        ExpDate: '12/31/2029',
      },
      {
        EPASystem: 'TRI',
        Statute: 'EP313',
        SourceID: '98108THBNG7500E',
        FacilityStatus: 'Last Reported for 2024',
        Universe: 'Toxics Release Inventory',
        ExpDate: null,
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WAD980982037',
        FacilityStatus: 'Active (H   S)',
        Universe: 'LQG',
        ExpDate: null,
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WAD009256819',
        FacilityStatus: 'Active (HPA S)',
        Universe: 'LQG, Legacy TSDF',
        ExpDate: null,
      },
      {
        EPASystem: 'TSCA',
        Statute: 'TSCA',
        SourceID: 'TSCA9381',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
      },
    ],
    SpatialMetadata: {
      RegistryID: '110017848105',
      Latitude83: '47.531169',
      Longitude83: '-122.310812',
    },
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate3Yr: '07/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '06/30/2026',
        },
        {
          Program: 'RCRA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'CAA',
          Inspections: '5',
          LastInspection: '07/08/2026',
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '0',
          QtrsInSNC: '0',
          InformalActions: '7',
          FormalActions: '2',
          Cases: null,
          TotalPenalties: '$1,750',
          TotalCasePenalties: null,
        },
        {
          Statute: 'CWA',
          Inspections: '4',
          LastInspection: '09/03/2025',
          CurrentStatus: 'Significant/Category I Noncompliance',
          QtrsInNC: '12',
          QtrsInSNC: '5',
          InformalActions: null,
          FormalActions: '2',
          Cases: null,
          TotalPenalties: '$0',
          TotalCasePenalties: null,
        },
        {
          Statute: 'RCRA',
          Inspections: '2',
          LastInspection: '03/27/2025',
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '2',
          QtrsInSNC: '0',
          InformalActions: '3',
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
      ],
    },
    ComplianceHistory: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate: '10/10/2021',
          EndDate: '06/30/2026',
        },
        {
          Program: 'RCRA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Inspection: [
        {
          Statute: 'CAA',
          SourceID: 'WAPSC0005303321147',
          EPASystem: 'ICIS-Air',
          ActivityType: 'Inspection/Evaluation',
          InspectionType: 'PCE Off-Site',
          LeadAgency: 'Local',
          Date: '07/15/2026',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'N',
          Finding: null,
          CompMonitorID: 'WAPSCAM000000000000010898',
        },
        {
          Statute: 'CAA',
          SourceID: 'WAPSC0005303321147',
          EPASystem: 'ICIS-Air',
          ActivityType: 'Inspection/Evaluation',
          InspectionType: 'PCE On-Site Record/Report Review',
          LeadAgency: 'Local',
          Date: '07/08/2026',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'N',
          Finding: null,
          CompMonitorID: 'WAPSCAM000000000000010897',
        },
        {
          Statute: 'CWA',
          SourceID: 'WAR000226',
          EPASystem: 'ICIS-NPDES',
          ActivityType: 'Inspection/Evaluation',
          InspectionType: 'Base Program - Evaluation',
          LeadAgency: 'State',
          Date: '09/03/2025',
          CMSFlag: 'Y',
          OfficialFlag: 'Y',
          SncFlag: 'N',
          Finding: null,
          CompMonitorID: 'WA000N601436',
        },
        {
          Statute: 'CWA',
          SourceID: 'WAR000226',
          EPASystem: 'ICIS-NPDES',
          ActivityType: 'Inspection/Evaluation',
          InspectionType: 'Base Program - Evaluation',
          LeadAgency: 'State',
          Date: '08/29/2023',
          CMSFlag: 'Y',
          OfficialFlag: 'Y',
          SncFlag: 'N',
          Finding: null,
          CompMonitorID: 'WA000N596730',
        },
        {
          Statute: 'RCRA',
          SourceID: 'WAD009256819',
          EPASystem: 'RCRAInfo',
          ActivityType: null,
          InspectionType: 'Compliance Evaluation Inspection',
          LeadAgency: 'State',
          Date: '03/27/2025',
          CMSFlag: 'Y',
          OfficialFlag: 'Y',
          SncFlag: 'N',
          Finding: 'Violations Or Compliance Issues Were Found',
          CompMonitorID: '001',
        },
        {
          Statute: 'RCRA',
          SourceID: 'WAD009256819',
          EPASystem: 'RCRAInfo',
          ActivityType: null,
          InspectionType: 'Focused Compliance Inspection',
          LeadAgency: 'State',
          Date: '03/27/2024',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'N',
          Finding: 'No Violations Or Compliance Issues Were Found',
          CompMonitorID: '001',
        },
      ],
    },
    FormalActions: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate: '10/10/2021',
          EndDate: '06/30/2026',
        },
      ],
      Action: [
        {
          Statute: 'CAA',
          SourceID: 'WAPSC0005303321147',
          ActionType: 'Administrative Order',
          LeadAgency: 'Local',
          ActionDate: '06/16/2022',
          PenaltyAmount: '$1,000',
          PenaltyDesc: null,
        },
        {
          Statute: 'CAA',
          SourceID: 'WAPSC0005303321147',
          ActionType: 'Administrative Order',
          LeadAgency: 'Local',
          ActionDate: '02/14/2022',
          PenaltyAmount: '$750',
          PenaltyDesc: null,
        },
        {
          Statute: 'CWA',
          SourceID: 'WAR314396',
          ActionType: 'State CWA Non Penalty AO',
          LeadAgency: 'State',
          ActionDate: '04/23/2025',
          PenaltyAmount: '$0',
          PenaltyDesc: null,
        },
        {
          Statute: 'CWA',
          SourceID: 'WAR315626',
          ActionType: 'State CWA Non Penalty AO',
          LeadAgency: 'State',
          ActionDate: '06/08/2026',
          PenaltyAmount: '$0',
          PenaltyDesc: null,
        },
      ],
    },
    CaseFormalActions: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate: '10/10/2021',
          EndDate: '06/30/2026',
        },
      ],
      Action: [
        {
          DataSource: 'I',
          StatuteCode: 'CAA',
          LawSectionCode: 'OTHER',
          CaseID: 'WAPSCAF000000000000000416',
          ActivityID: '3603289441',
          EPASystem: 'ICIS-Air',
          SourceID: 'AIR/WAPSC0005303321147',
          ActivityName: null,
          LeadAgency: 'Local',
          CaseType: 'Administrative - Formal',
          CaseName: '22-0098CP CP',
          IssueDate: '06/16/2022',
          NumberSettlements: '1',
          Settlements: {
            Settlement: [
              {
                TotalCostRecovery: '$0',
                SettlementDate: '06/16/2022',
                FederalPenalty: '$0',
                StateLocalPenalty: '$1,000',
                PenaltyAmountCollected: null,
                SepCost: '$0',
                CompActionCost: '$0',
              },
            ],
          },
        },
        {
          DataSource: 'I',
          StatuteCode: 'CAA',
          LawSectionCode: 'OTHER',
          CaseID: 'WAPSCAF000000000000000400',
          ActivityID: '3603057585',
          EPASystem: 'ICIS-Air',
          SourceID: 'AIR/WAPSC0005303321147',
          ActivityName: null,
          LeadAgency: 'Local',
          CaseType: 'Administrative - Formal',
          CaseName: '22-0025CP CP',
          IssueDate: '02/14/2022',
          NumberSettlements: '1',
          Settlements: {
            Settlement: [
              {
                TotalCostRecovery: '$0',
                SettlementDate: '02/14/2022',
                FederalPenalty: '$0',
                StateLocalPenalty: '$750',
                PenaltyAmountCollected: null,
                SepCost: '$0',
                CompActionCost: '$0',
              },
            ],
          },
        },
        {
          DataSource: 'I',
          StatuteCode: 'CWA',
          LawSectionCode: 'OTHER',
          CaseID: 'WA-794715',
          ActivityID: '3604979021',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'NPDES/WAR315626',
          ActivityName: null,
          LeadAgency: 'State',
          CaseType: 'Administrative - Formal',
          CaseName: 'Admin Order -  Companion Order',
          IssueDate: '06/08/2026',
          NumberSettlements: '1',
          Settlements: {
            Settlement: [
              {
                TotalCostRecovery: '$0',
                SettlementDate: '06/08/2026',
                FederalPenalty: '$0',
                StateLocalPenalty: '$0',
                PenaltyAmountCollected: null,
                SepCost: '$0',
                CompActionCost: '$0',
              },
            ],
          },
        },
        {
          DataSource: 'I',
          StatuteCode: 'CWA',
          LawSectionCode: 'OTHER',
          CaseID: 'WA-793990',
          ActivityID: '3604458806',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'NPDES/WAR314396',
          ActivityName: null,
          LeadAgency: 'State',
          CaseType: 'Administrative - Formal',
          CaseName: 'Admin Order -  Companion Order',
          IssueDate: '04/23/2025',
          NumberSettlements: '1',
          Settlements: {
            Settlement: [
              {
                TotalCostRecovery: '$0',
                SettlementDate: '04/23/2025',
                FederalPenalty: '$0',
                StateLocalPenalty: '$0',
                PenaltyAmountCollected: null,
                SepCost: '$0',
                CompActionCost: '$0',
              },
            ],
          },
        },
      ],
    },
    TRIHistory: {
      Sources: [
        {
          ReleaseYear: [
            {
              SourceID: '98108THBNG7500E',
              Year: '2024',
              TotalAirEmissions: '10,700',
              SurfaceWaterDischarges: '0',
              UndergroundInjections: null,
              ReleasesToLand: null,
              OffSiteTransfersPOTWS: '8,865',
              TotalOnSiteReleases: '10,700',
              TotalOffSiteReleases: '12,864',
              TotalReleasesTransfers: '23,564',
            },
            {
              SourceID: '98108THBNG7500E',
              Year: '2023',
              TotalAirEmissions: '1,464',
              SurfaceWaterDischarges: '0',
              UndergroundInjections: null,
              ReleasesToLand: null,
              OffSiteTransfersPOTWS: '8,866',
              TotalOnSiteReleases: '1,464',
              TotalOffSiteReleases: '19,899',
              TotalReleasesTransfers: '21,363',
            },
          ],
        },
      ],
    },
  },
};

/** `dfr_rest_services.get_dfr?p_id=110070322017` (also answered for TRI ID `9867WSNRWD1981S`) — TRI-only, no compliance summaries. */
export const DFR_USNR_110070322017 = {
  Results: {
    Message: 'Success',
    RegistryID: '110070322017',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110070322017',
        FacilityName: 'USNR WOODLAND DIVISION',
        FacilityStreet: '1981 SCHURMAN WAY',
        FacilityCity: 'WOODLAND',
        FacilityState: 'WA',
        FacilityZip: '98674',
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: null,
        Latitude: '45.92578',
        Longitude: '-122.75974',
      },
      {
        EPASystem: 'TRI',
        Statute: 'EP313',
        SourceID: '9867WSNRWD1981S',
        FacilityCountyName: 'Cowlitz County',
        FacilityFipsCode: '53015',
        FacilityStatus: 'Last Reported for 2024',
      },
    ],
    SpatialMetadata: {
      RegistryID: '110070322017',
      Latitude83: '45.92578',
      Longitude83: '-122.75974',
    },
    EnforcementComplianceSummaries: {},
    ComplianceHistory: {},
    FormalActions: {},
    CaseFormalActions: {},
    TRIHistory: {
      Sources: [
        {
          ReleaseYear: [
            {
              SourceID: '9867WSNRWD1981S',
              Year: '2024',
              TotalAirEmissions: '30',
              SurfaceWaterDischarges: '0',
              UndergroundInjections: null,
              ReleasesToLand: null,
              OffSiteTransfersPOTWS: '0',
              TotalOnSiteReleases: '30',
              TotalOffSiteReleases: '75,193',
              TotalReleasesTransfers: '75,223',
            },
            {
              SourceID: '9867WSNRWD1981S',
              Year: '2023',
              TotalAirEmissions: '18',
              SurfaceWaterDischarges: '0',
              UndergroundInjections: null,
              ReleasesToLand: '0',
              OffSiteTransfersPOTWS: '0',
              TotalOnSiteReleases: '18',
              TotalOffSiteReleases: '291,090',
              TotalReleasesTransfers: '291,108',
            },
          ],
        },
      ],
    },
  },
};

/** `dfr_rest_services.get_dfr?p_id=110000897646` — one EIS (Statute CAA) entry and no ICIS-Air record. */
export const DFR_EIS_ONLY_110000897646 = {
  Results: {
    Message: 'Success',
    RegistryID: '110000897646',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110000897646',
        FacilityName: 'BOEING MILITARY FLIGHT CENTER',
        FacilityStreet: '10002 E MARGINAL WAY S',
        FacilityCity: 'TUKWILA',
        FacilityState: 'WA',
        FacilityZip: '98168',
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: null,
        Latitude: '47.51507',
        Longitude: '-122.293877',
      },
      {
        EPASystem: 'EIS',
        Statute: 'CAA',
        SourceID: '12156711',
        FacilityStatus: null,
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR000150',
        FacilityStatus: 'Effective',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR309096',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
      },
      {
        EPASystem: 'TRI',
        Statute: 'EP313',
        SourceID: '98108BNGML10700',
        FacilityStatus: 'Last Reported for 1990',
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WAD981771017',
        FacilityStatus: 'Inactive (     )',
      },
    ],
    SpatialMetadata: {
      RegistryID: '110000897646',
      Latitude83: '47.51507',
      Longitude83: '-122.293877',
    },
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate3Yr: '07/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '06/30/2026',
        },
        {
          Program: 'RCRA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'CAA',
          Inspections: null,
          LastInspection: null,
          CurrentStatus: null,
          QtrsInNC: null,
          QtrsInSNC: null,
          InformalActions: null,
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
        {
          Statute: 'CWA',
          Inspections: null,
          LastInspection: '04/04/2018',
          CurrentStatus: 'Violation Identified',
          QtrsInNC: '12',
          QtrsInSNC: '0',
          InformalActions: null,
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
        {
          Statute: 'RCRA',
          Inspections: null,
          LastInspection: null,
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '0',
          QtrsInSNC: '0',
          InformalActions: null,
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
      ],
    },
    ComplianceHistory: {},
    FormalActions: {},
    CaseFormalActions: {},
    TRIHistory: {},
  },
};

/** `dfr_rest_services.get_dfr?p_id=110005318012` — RCRA only, significant noncomplier with two formal actions. */
export const DFR_RCRA_ONLY_110005318012 = {
  Results: {
    Message: 'Success',
    RegistryID: '110005318012',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110005318012',
        FacilityName: 'SEATTLE BARREL CO',
        FacilityStreet: '4716 AIRPORT WAY S',
        FacilityCity: 'SEATTLE',
        FacilityState: 'WA',
        FacilityZip: '98108',
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: null,
        Latitude: '47.560662',
        Longitude: '-122.32299',
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WAD027470111',
        FacilityCountyName: 'King County',
        FacilityFipsCode: '53033',
        FacilityStatus: 'Active (H   S)',
      },
    ],
    SpatialMetadata: {
      RegistryID: '110005318012',
      Latitude83: '47.560662',
      Longitude83: '-122.32299',
    },
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'RCRA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'RCRA',
          Inspections: '1',
          LastInspection: '02/12/2025',
          CurrentStatus: 'Significant Noncomplier',
          QtrsInNC: '7',
          QtrsInSNC: '5',
          InformalActions: '2',
          FormalActions: '2',
          Cases: null,
          TotalPenalties: '$0',
          TotalCasePenalties: null,
        },
      ],
    },
    ComplianceHistory: {
      ProgramDates: [
        {
          Program: 'RCRA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Inspection: [
        {
          Statute: 'RCRA',
          SourceID: 'WAD027470111',
          EPASystem: 'RCRAInfo',
          ActivityType: null,
          InspectionType: 'Non-Financial Record Review',
          LeadAgency: 'State',
          Date: '10/22/2025',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'N',
          Finding: 'Violations Or Compliance Issues Were Found',
          CompMonitorID: '001',
        },
        {
          Statute: 'RCRA',
          SourceID: 'WAD027470111',
          EPASystem: 'RCRAInfo',
          ActivityType: null,
          InspectionType: 'Non-Financial Record Review',
          LeadAgency: 'State',
          Date: '09/24/2025',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'N',
          Finding: 'Violations Or Compliance Issues Were Found',
          CompMonitorID: '001',
        },
        {
          Statute: 'RCRA',
          SourceID: 'WAD027470111',
          EPASystem: 'RCRAInfo',
          ActivityType: null,
          InspectionType: 'Significant Non-Complier',
          LeadAgency: 'State',
          Date: '09/19/2025',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'Y',
          Finding: null,
          CompMonitorID: '001',
        },
        {
          Statute: 'RCRA',
          SourceID: 'WAD027470111',
          EPASystem: 'RCRAInfo',
          ActivityType: null,
          InspectionType: 'Compliance Evaluation Inspection',
          LeadAgency: 'State',
          Date: '02/12/2025',
          CMSFlag: 'Y',
          OfficialFlag: 'Y',
          SncFlag: 'N',
          Finding: 'Violations Or Compliance Issues Were Found',
          CompMonitorID: '001',
        },
      ],
    },
    FormalActions: {
      ProgramDates: [
        {
          Program: 'RCRA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Action: [
        {
          Statute: 'RCRA',
          SourceID: 'WAD027470111',
          ActionType: 'FINAL PENALTY',
          LeadAgency: 'State',
          ActionDate: '02/12/2026',
          PenaltyAmount: null,
          PenaltyDesc: null,
        },
        {
          Statute: 'RCRA',
          SourceID: 'WAD027470111',
          ActionType: 'INITIAL 3008(A) COMPLIANCE',
          LeadAgency: 'State',
          ActionDate: '08/18/2025',
          PenaltyAmount: null,
          PenaltyDesc: null,
        },
      ],
    },
    CaseFormalActions: {
      ProgramDates: [
        {
          Program: 'RCRA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Action: [
        {
          DataSource: 'R',
          StatuteCode: 'RCRA',
          LawSectionCode: null,
          CaseID: null,
          ActivityID: null,
          EPASystem: 'RCRAInfo',
          SourceID: 'RCRAINFO/WAD027470111',
          ActivityName: null,
          LeadAgency: 'State',
          CaseType: 'FINAL PENALTY',
          CaseName: null,
          IssueDate: null,
          NumberSettlements: '1',
          Settlements: {
            Settlement: [
              {
                TotalCostRecovery: null,
                SettlementDate: '02/12/2026',
                FederalPenalty: '$0',
                StateLocalPenalty: null,
                PenaltyAmountCollected: null,
                SepCost: null,
                CompActionCost: null,
              },
            ],
          },
        },
        {
          DataSource: 'R',
          StatuteCode: 'RCRA',
          LawSectionCode: null,
          CaseID: null,
          ActivityID: null,
          EPASystem: 'RCRAInfo',
          SourceID: 'RCRAINFO/WAD027470111',
          ActivityName: null,
          LeadAgency: 'State',
          CaseType: 'INITIAL 3008(A) COMPLIANCE',
          CaseName: null,
          IssueDate: null,
          NumberSettlements: '1',
          Settlements: {
            Settlement: [
              {
                TotalCostRecovery: null,
                SettlementDate: '08/18/2025',
                FederalPenalty: '$0',
                StateLocalPenalty: null,
                PenaltyAmountCollected: null,
                SepCost: null,
                CompActionCost: null,
              },
            ],
          },
        },
      ],
    },
    TRIHistory: {},
  },
};

/** `dfr_rest_services.get_dfr?p_id=110015969941` — three TRI IDs from successive operators, listed out of reporting order. */
export const DFR_THREE_TRI_IDS_110015969941 = {
  Results: {
    Message: 'Success',
    RegistryID: '110015969941',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110015969941',
        FacilityName: 'NUCOR STEEL SEATTLE INC',
        FacilityStreet: '2424 SW ANDOVER ST',
        FacilityCity: 'SEATTLE',
        FacilityState: 'WA',
        FacilityZip: '98106',
        FacilityCountyName: 'King County',
        FacilityFipsCode: '53033',
        FacilityStatus: null,
        Latitude: '47.569331',
        Longitude: '-122.367332',
      },
      {
        EPASystem: 'ICIS',
        Statute: '',
        SourceID: '13265',
        FacilityStatus: null,
      },
      {
        EPASystem: 'ICIS-Air',
        Statute: 'CAA',
        SourceID: 'WAPSC0005303300006',
        FacilityStatus: 'Operating',
      },
      {
        EPASystem: 'CEDRI',
        Statute: 'CAA',
        SourceID: 'CEDRI10207719',
        FacilityStatus: null,
      },
      {
        EPASystem: 'EIS',
        Statute: 'CAA',
        SourceID: '6279511',
        FacilityStatus: null,
      },
      {
        EPASystem: 'EIS',
        Statute: 'CAA',
        SourceID: '7503711',
        FacilityStatus: null,
      },
      {
        EPASystem: 'GHGRP',
        Statute: 'CAA',
        SourceID: '1000029',
        FacilityStatus:
          'Reporting Year 2023:  Emitter - Reporting and meeting Verification requirements.',
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WA0031305',
        FacilityStatus: 'Admin Continued',
      },
      {
        EPASystem: 'TRI',
        Statute: 'EP313',
        SourceID: '98106HCKTT2424S',
        FacilityStatus: 'Last Reported for 2002',
      },
      {
        EPASystem: 'TRI',
        Statute: 'EP313',
        SourceID: '98106SLMNB2424S',
        FacilityStatus: 'Last Reported for 2024',
      },
      {
        EPASystem: 'TRI',
        Statute: 'EP313',
        SourceID: '98106STTLS2414S',
        FacilityStatus: 'Last Reported for 1990',
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WAD009265851',
        FacilityStatus: 'Inactive (     )',
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WA0000360107',
        FacilityStatus: 'Inactive (     )',
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WAD988487583',
        FacilityStatus: 'Active (H   S)',
      },
      {
        EPASystem: 'TSCA',
        Statute: 'TSCA',
        SourceID: 'TSCA5690',
        FacilityStatus: null,
      },
      {
        EPASystem: 'TSCA',
        Statute: 'TSCA',
        SourceID: '100607307',
        FacilityStatus: null,
      },
      {
        EPASystem: 'TSCA',
        Statute: 'TSCA',
        SourceID: '3190',
        FacilityStatus: null,
      },
      {
        EPASystem: 'TSCA',
        Statute: 'TSCA',
        SourceID: 'TSCA5828',
        FacilityStatus: null,
      },
    ],
    SpatialMetadata: {
      RegistryID: '110015969941',
      Latitude83: '47.569331',
      Longitude83: '-122.367332',
    },
    // The whole section: 331110 and 331111 recur across sources.
    NAICS: {
      Sources: [
        {
          NAICSCodes: [
            {
              SourceID: '1000029',
              EPASystem: 'GHGRP',
              NAICSCode: '331110',
              NAICSDesc: 'Iron and Steel Mills and Ferroalloy Manufacturing',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: '6279511',
              EPASystem: 'EIS',
              NAICSCode: '2123',
              NAICSDesc: 'Nonmetallic Mineral Mining and Quarrying',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: '7503711',
              EPASystem: 'EIS',
              NAICSCode: '331110',
              NAICSDesc: 'Iron and Steel Mills and Ferroalloy Manufacturing',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: '98106HCKTT2424S',
              EPASystem: 'TRI',
              NAICSCode: '331111',
              NAICSDesc: 'Iron and Steel Mills',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: '98106SLMNB2424S',
              EPASystem: 'TRI',
              NAICSCode: '331110',
              NAICSDesc: 'Iron and Steel Mills and Ferroalloy Manufacturing',
            },
            {
              SourceID: '98106SLMNB2424S',
              EPASystem: 'TRI',
              NAICSCode: '331111',
              NAICSDesc: 'Iron and Steel Mills',
            },
            {
              SourceID: '98106SLMNB2424S',
              EPASystem: 'TRI',
              NAICSCode: '331221',
              NAICSDesc: 'Rolled Steel Shape Manufacturing',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: '98106STTLS2414S',
              EPASystem: 'TRI',
              NAICSCode: '331111',
              NAICSDesc: 'Iron and Steel Mills',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: 'CEDRI10207719',
              EPASystem: 'CEDRI',
              NAICSCode: '331110',
              NAICSDesc: 'Iron and Steel Mills and Ferroalloy Manufacturing',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: 'WA0000360107',
              EPASystem: 'RCRAInfo',
              NAICSCode: '332618',
              NAICSDesc: 'Other Fabricated Wire Product Manufacturing',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: 'WA0031305',
              EPASystem: 'ICIS-NPDES',
              NAICSCode: '331111',
              NAICSDesc: 'Iron and Steel Mills',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: 'WAD009265851',
              EPASystem: 'RCRAInfo',
              NAICSCode: '23721',
              NAICSDesc: 'Land Subdivision',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: 'WAD988487583',
              EPASystem: 'RCRAInfo',
              NAICSCode: '331110',
              NAICSDesc: 'Iron and Steel Mills and Ferroalloy Manufacturing',
            },
          ],
        },
        {
          NAICSCodes: [
            {
              SourceID: 'WAPSC0005303300006',
              EPASystem: 'ICIS-Air',
              NAICSCode: '331110',
              NAICSDesc: 'Iron and Steel Mills and Ferroalloy Manufacturing',
            },
          ],
        },
      ],
    },
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate3Yr: '07/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '06/30/2026',
        },
        {
          Program: 'RCRA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'CAA',
          Inspections: '5',
          LastInspection: '03/10/2026',
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '0',
          QtrsInSNC: '0',
          InformalActions: '3',
          FormalActions: '1',
          Cases: null,
          TotalPenalties: '$2,000',
          TotalCasePenalties: null,
        },
        {
          Statute: 'CWA',
          Inspections: '2',
          LastInspection: '07/14/2026',
          CurrentStatus: 'Violation Identified',
          QtrsInNC: '12',
          QtrsInSNC: '0',
          InformalActions: null,
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
        {
          Statute: 'RCRA',
          Inspections: '1',
          LastInspection: '12/07/2022',
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '0',
          QtrsInSNC: '0',
          InformalActions: '1',
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
      ],
    },
    ComplianceHistory: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate: '10/10/2021',
          EndDate: '06/30/2026',
        },
        {
          Program: 'RCRA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Inspection: [
        {
          Statute: 'CAA',
          SourceID: 'WAPSC0005303300006',
          EPASystem: 'ICIS-Air',
          ActivityType: 'Inspection/Evaluation',
          InspectionType: 'PCE Off-Site',
          LeadAgency: 'Local',
          Date: '07/08/2026',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'N',
          Finding: null,
          CompMonitorID: 'WAPSCAM000000000000010875',
        },
        {
          Statute: 'CWA',
          SourceID: 'WA0031305',
          EPASystem: 'ICIS-NPDES',
          ActivityType: 'Inspection/Evaluation',
          InspectionType: 'Base Program - Evaluation (IU)',
          LeadAgency: 'State',
          Date: '07/14/2026',
          CMSFlag: 'Y',
          OfficialFlag: 'Y',
          SncFlag: 'N',
          Finding: null,
          CompMonitorID: 'WA000N602228',
        },
        {
          Statute: 'RCRA',
          SourceID: 'WAD988487583',
          EPASystem: 'RCRAInfo',
          ActivityType: null,
          InspectionType: 'Facility Self Disclosure',
          LeadAgency: 'State',
          Date: '05/04/2023',
          CMSFlag: 'N',
          OfficialFlag: 'N',
          SncFlag: 'N',
          Finding: 'No Violations Or Compliance Issues Were Found',
          CompMonitorID: '001',
        },
      ],
    },
    FormalActions: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Action: [
        {
          Statute: 'CAA',
          SourceID: 'WAPSC0005303300006',
          ActionType: 'Administrative Order',
          LeadAgency: 'Local',
          ActionDate: '06/16/2022',
          PenaltyAmount: '$2,000',
          PenaltyDesc: null,
        },
      ],
    },
    CaseFormalActions: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Action: [
        {
          DataSource: 'I',
          StatuteCode: 'CAA',
          LawSectionCode: 'OTHER',
          CaseID: 'WAPSCAF000000000000000409',
          ActivityID: '3603289444',
          EPASystem: 'ICIS-Air',
          SourceID: 'AIR/WAPSC0005303300006',
          ActivityName: null,
          LeadAgency: 'Local',
          CaseType: 'Administrative - Formal',
          CaseName: '22-0099CP CP',
          IssueDate: '06/16/2022',
          NumberSettlements: '1',
          Settlements: {
            Settlement: [
              {
                TotalCostRecovery: '$0',
                SettlementDate: '06/16/2022',
                FederalPenalty: '$0',
                StateLocalPenalty: '$2,000',
                PenaltyAmountCollected: null,
                SepCost: '$0',
                CompActionCost: '$0',
              },
            ],
          },
        },
      ],
    },
    TRIHistory: {
      Sources: [
        {
          ReleaseYear: [
            {
              SourceID: '98106SLMNB2424S',
              Year: '2024',
              TotalAirEmissions: '3,917',
              SurfaceWaterDischarges: '8',
              UndergroundInjections: null,
              ReleasesToLand: null,
              OffSiteTransfersPOTWS: '0',
              TotalOnSiteReleases: '3,925',
              TotalOffSiteReleases: '5,826,743',
              TotalReleasesTransfers: '5,830,668',
            },
            {
              SourceID: '98106SLMNB2424S',
              Year: '2023',
              TotalAirEmissions: '3,097',
              SurfaceWaterDischarges: '11',
              UndergroundInjections: null,
              ReleasesToLand: null,
              OffSiteTransfersPOTWS: '1',
              TotalOnSiteReleases: '3,108',
              TotalOffSiteReleases: '7,320,709',
              TotalReleasesTransfers: '7,323,817',
            },
          ],
        },
      ],
    },
  },
};

/** `dfr_rest_services.get_dfr?p_id=110000536661` — one RMP (Statute CAA) entry and no ICIS-Air record. */
export const DFR_RMP_ONLY_110000536661 = {
  Results: {
    Message: 'Success',
    RegistryID: '110000536661',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110000536661',
        FacilityName: 'AIRCO GASES DIV OF BOC SEATTLE',
        FacilityStreet: '7700 14TH AVE S',
        FacilityCity: 'SEATTLE',
        FacilityState: 'WA',
        FacilityZip: '98108',
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: null,
        Latitude: '47.534167',
        Longitude: '-122.314444',
      },
      {
        EPASystem: 'ICIS',
        Statute: '',
        SourceID: '6684337',
        FacilityStatus: null,
      },
      {
        EPASystem: 'RMP',
        Statute: 'CAA',
        SourceID: '100000025992',
        FacilityStatus: null,
      },
      {
        EPASystem: 'SEMS',
        Statute: 'CERCLA',
        SourceID: 'WAD097818983',
        FacilityStatus: null,
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'WAR001219',
        FacilityStatus: 'Terminated; Compliance Tracking Off',
      },
      {
        EPASystem: 'TRI',
        Statute: 'EP313',
        SourceID: '98108RCDST77001',
        FacilityStatus: 'Last Reported for 1993',
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'WAD097818983',
        FacilityStatus: 'Active (    S)',
      },
      {
        EPASystem: 'TSCA',
        Statute: 'TSCA',
        SourceID: 'TSCA9196',
        FacilityStatus: null,
      },
      {
        EPASystem: 'TSCA',
        Statute: 'TSCA',
        SourceID: '100604898',
        FacilityStatus: null,
      },
    ],
    SpatialMetadata: {
      RegistryID: '110000536661',
      Latitude83: '47.534167',
      Longitude83: '-122.314444',
    },
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'CAA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
        {
          Program: 'CWA',
          StartDate3Yr: '07/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '06/30/2026',
        },
        {
          Program: 'RCRA',
          StartDate3Yr: '10/01/2023',
          StartDate5Yr: '10/10/2021',
          EndDate: '09/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'CAA',
          Inspections: null,
          LastInspection: null,
          CurrentStatus: null,
          QtrsInNC: null,
          QtrsInSNC: null,
          InformalActions: null,
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
        {
          Statute: 'CWA',
          Inspections: null,
          LastInspection: '10/26/2011',
          CurrentStatus: 'Terminated Permit',
          QtrsInNC: '0',
          QtrsInSNC: '0',
          InformalActions: null,
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
        {
          Statute: 'RCRA',
          Inspections: null,
          LastInspection: null,
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '0',
          QtrsInSNC: '0',
          InformalActions: null,
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
      ],
    },
    ComplianceHistory: {},
    FormalActions: {},
    CaseFormalActions: {},
    TRIHistory: {},
  },
};

/** `echo_rest_services.get_facility_info?p_frs=110017848105` — one row, no QueryID follow-up needed. */
export const FACILITY_INFO_BOEING_110017848105 = {
  Results: {
    Message: 'Success',
    QueryID: '577',
    QueryRows: '1',
    Facilities: [
      {
        RegistryID: '110017848105',
        FacName: 'BOEING NORTH BOEING FIELD',
        FacCounty: 'KING',
        FacDerivedStctyFIPS: '53033',
        FacSNCFlg: 'Y',
        FacQtrsWithNC: '12',
        FacComplianceStatus: 'Significant Violation',
        CAAComplianceStatus: 'No Violation Identified',
        CWAComplianceStatus: 'Failure to Report DMR - Not Received',
        RCRAComplianceStatus: 'No Violation Identified',
        SDWAComplianceStatus: null,
        TRIIDs: '98108THBNG7500E',
      },
    ],
  },
};

/** `echo_rest_services.get_facility_info?p_frs=110070322017` — TRI-only row with no compliance status. */
export const FACILITY_INFO_USNR_110070322017 = {
  Results: {
    Message: 'Success',
    QueryID: '580',
    QueryRows: '1',
    Facilities: [
      {
        RegistryID: '110070322017',
        FacName: 'USNR WOODLAND DIVISION',
        FacCounty: null,
        FacDerivedStctyFIPS: '53015',
        FacSNCFlg: 'N',
        FacQtrsWithNC: null,
        FacComplianceStatus: null,
        CAAComplianceStatus: null,
        CWAComplianceStatus: null,
        RCRAComplianceStatus: null,
        SDWAComplianceStatus: null,
        TRIIDs: '9867WSNRWD1981S',
      },
    ],
  },
};

/** `echo_rest_services.get_facility_info?p_frs=110005318012`. */
export const FACILITY_INFO_RCRA_ONLY_110005318012 = {
  Results: {
    Message: 'Success',
    QueryID: '585',
    QueryRows: '1',
    Facilities: [
      {
        RegistryID: '110005318012',
        FacName: 'SEATTLE BARREL CO',
        FacCounty: 'KING',
        FacDerivedStctyFIPS: '53033',
        FacSNCFlg: 'Y',
        FacQtrsWithNC: '7',
        FacComplianceStatus: 'Significant Violation',
        CAAComplianceStatus: null,
        CWAComplianceStatus: null,
        RCRAComplianceStatus: 'Significant Noncomplier',
        SDWAComplianceStatus: null,
        TRIIDs: null,
      },
    ],
  },
};

/** `dfr_rest_services.get_dfr?p_id=110000350509` — HTTP 200 error body for an unknown ID. */
export const INVALID_ID_110000350509 = {
  Results: { Error: { ErrorMessage: 'ID 110000350509 is invalid.' } },
};

/** `echo_rest_services.get_qid?qid=999999999` and `case_rest_services.get_qid?qid=999999999` — HTTP 200. */
export const QUERY_ID_NOT_FOUND = {
  Results: { Error: { ErrorMessage: 'QueryID 999999999 not found in ECHO.' } },
};

/** The `qcolumns` the facility search fixtures below were captured with. */
const SEARCH_QCOLUMNS = '1,2,3,4,5,6,7,19,20,28,38,43,62,70,83,93,100,101,102,103';

/**
 * `echo_rest_services.get_facility_info?p_zip=98108&p_med=A&responseset=3&qcolumns=…` —
 * 26 matches, rows left to get_qid. Summary counts and cluster data trimmed.
 */
export const FACILITY_SEARCH_AIR_98108 = {
  Results: {
    Message: 'Success',
    QueryID: '293',
    QueryRows: '26',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_zip', QV: '98108' },
      { QP: 'p_med', QV: 'A' },
      { QP: 'responseset', QV: '3' },
      { QP: 'qcolumns', QV: SEARCH_QCOLUMNS },
    ],
  },
};

/** `echo_rest_services.get_qid?qid=293&pageno=1&qcolumns=…` — page 1 of the search above. */
export const FACILITY_SEARCH_AIR_98108_PAGE = {
  Results: {
    Message: 'Working',
    QueryRows: '26',
    QueryID: '293',
    PageNo: '1',
    Facilities: [
      {
        FacName: 'ACE GALVANIZING INC 96TH',
        FacStreet: '429 S 96TH',
        FacCity: 'SEATTLE',
        FacState: 'WA',
        FacZip: '98108',
        RegistryID: '110000489481',
        FacCounty: 'KING',
        FacLat: '47.516933',
        FacLong: '-122.328652',
        TRIIDs: '98108CCLVN429SO',
        FacComplianceStatus: 'Violation Identified',
        FacInspectionCount: '5',
        FacTotalPenalties: '$0',
        TRIReleasesTransfers: '178807',
        FacFIPSCode: '53033',
        FacDerivedStctyFIPS: '53033',
        AIRFlag: 'Y',
        NPDESFlag: 'Y',
        SDWISFlag: 'N',
        RCRAFlag: 'Y',
      },
      {
        FacName: 'AERO LAC INC',
        FacStreet: '420 S 96TH ST',
        FacCity: 'SEATTLE',
        FacState: 'WA',
        FacZip: '98108',
        RegistryID: '110001916927',
        FacCounty: 'KING',
        FacLat: '47.51832',
        FacLong: '-122.327944',
        TRIIDs: null,
        FacComplianceStatus: 'No Violation Identified',
        FacInspectionCount: '1',
        FacTotalPenalties: '$0',
        TRIReleasesTransfers: null,
        FacFIPSCode: '53033',
        FacDerivedStctyFIPS: '53033',
        AIRFlag: 'Y',
        NPDESFlag: 'N',
        SDWISFlag: 'N',
        RCRAFlag: 'Y',
      },
      {
        FacName: 'ART BRASS PLATING INC SEATTLE',
        FacStreet: '5516 3RD AVE S',
        FacCity: 'SEATTLE',
        FacState: 'WA',
        FacZip: '98108',
        RegistryID: '110000489579',
        FacCounty: 'KING',
        FacLat: '47.552916',
        FacLong: '-122.330352',
        TRIIDs: '98108RTBRS55163',
        FacComplianceStatus: 'No Violation Identified',
        FacInspectionCount: '7',
        FacTotalPenalties: '$5,000',
        TRIReleasesTransfers: null,
        FacFIPSCode: '53033',
        FacDerivedStctyFIPS: '53033',
        AIRFlag: 'Y',
        NPDESFlag: 'N',
        SDWISFlag: 'N',
        RCRAFlag: 'Y',
      },
    ],
  },
};

/**
 * `echo_rest_services.get_facility_info?p_zip=98108&p_med=S&responseset=3&qcolumns=…` — a
 * one-row match ECHO returns inline, with no get_qid follow-up needed.
 */
export const FACILITY_SEARCH_SDWA_98108_INLINE = {
  Results: {
    Message: 'Success',
    QueryID: '301',
    QueryRows: '1',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_zip', QV: '98108' },
      { QP: 'p_med', QV: 'S' },
      { QP: 'responseset', QV: '3' },
      { QP: 'qcolumns', QV: SEARCH_QCOLUMNS },
    ],
    Facilities: [
      {
        ObjectId: '1',
        FacName: 'UPS-HERMISTON-TP FOR WELL',
        FacStreet: '4455 7TH AVE S',
        FacCity: 'SEATTLE',
        FacState: 'WA',
        FacZip: '98108',
        RegistryID: '110052458023',
        FacCounty: 'UMATILLA',
        FacLat: '47.56249',
        FacLong: '-122.32412',
        TRIIDs: null,
        FacComplianceStatus: 'Violation Identified',
        FacInspectionCount: '0',
        FacTotalPenalties: '$0',
        TRIReleasesTransfers: null,
        FacFIPSCode: '53033',
        FacDerivedStctyFIPS: '53033',
        AIRFlag: 'N',
        NPDESFlag: 'N',
        SDWISFlag: 'Y',
        RCRAFlag: 'N',
      },
    ],
  },
};

/**
 * `echo_rest_services.get_facility_info?p_st=WA&p_fn=NUCOR&responseset=5&qcolumns=…`, captured
 * 2026-11-01 — 6 matches, rows left to get_qid. Summary counts and cluster data trimmed.
 */
export const FACILITY_SEARCH_NUCOR_WA = {
  Results: {
    Message: 'Success',
    QueryID: '250',
    QueryRows: '6',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_fn', QV: 'NUCOR' },
      { QP: 'p_st', QV: 'WA' },
      { QP: 'responseset', QV: '5' },
      { QP: 'qcolumns', QV: SEARCH_QCOLUMNS },
    ],
  },
};

/**
 * `echo_rest_services.get_qid?qid=250&pageno=1&qcolumns=…` — page 1 of the search above, cut to
 * its first and fourth rows: HARRIS REBAR AUBURN, matched through a name ECHO records for it other
 * than FacName, with null TRIIDs; and NUCOR STEEL SEATTLE INC with three space-separated TRI IDs.
 */
export const FACILITY_SEARCH_NUCOR_WA_PAGE = {
  Results: {
    Message: 'Working',
    QueryRows: '6',
    QueryID: '250',
    PageNo: '1',
    Facilities: [
      {
        FacName: 'HARRIS REBAR AUBURN',
        FacStreet: '3512 B ST NW',
        FacCity: 'AUBURN',
        FacState: 'WA',
        FacZip: '98001',
        RegistryID: '110042146638',
        FacCounty: 'KING',
        FacLat: '47.338585',
        FacLong: '-122.232712',
        TRIIDs: null,
        FacComplianceStatus: 'Violation Identified',
        FacInspectionCount: '1',
        FacTotalPenalties: '$0',
        TRIReleasesTransfers: null,
        FacFIPSCode: '53033',
        FacDerivedStctyFIPS: '53033',
        AIRFlag: 'N',
        NPDESFlag: 'Y',
        SDWISFlag: 'N',
        RCRAFlag: 'Y',
      },
      {
        FacName: 'NUCOR STEEL SEATTLE INC',
        FacStreet: '2424 SW ANDOVER ST',
        FacCity: 'SEATTLE',
        FacState: 'WA',
        FacZip: '98106',
        RegistryID: '110015969941',
        FacCounty: 'KING',
        FacLat: '47.569331',
        FacLong: '-122.367332',
        TRIIDs: '98106HCKTT2424S 98106SLMNB2424S 98106STTLS2414S',
        FacComplianceStatus: 'Violation Identified',
        FacInspectionCount: '8',
        FacTotalPenalties: '$2,000',
        TRIReleasesTransfers: '5830668',
        FacFIPSCode: '53033',
        FacDerivedStctyFIPS: '53033',
        AIRFlag: 'Y',
        NPDESFlag: 'Y',
        SDWISFlag: 'N',
        RCRAFlag: 'Y',
      },
    ],
  },
};

/**
 * `case_rest_services.get_case_info?p_state=WA&p_from_date=01/01/2024&p_to_date=12/31/2024&
 * p_milestone=CMF,CPOA&p_civil_criminal_indicator=CI&responseset=2` — ECHO echoes the
 * defaults it was not sent (p_name_type, mapset) and omits responseset. Summary counts trimmed.
 */
export const CASE_INFO_WA_2024_CIVIL = {
  Results: {
    Message: 'Success',
    QueryID: '429',
    QueryRows: '87',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_milestone', QV: 'CMF,CPOA' },
      { QP: 'p_from_date', QV: '01/01/2024' },
      { QP: 'p_to_date', QV: '12/31/2024' },
      { QP: 'p_name_type', QV: 'ANY' },
      { QP: 'p_state', QV: 'WA' },
      { QP: 'p_civil_criminal_indicator', QV: 'CI' },
      { QP: 'responseset', QV: '2' },
      { QP: 'mapset', QV: '2000' },
    ],
  },
};

/** `case_rest_services.get_qid?qid=429&pageno=1` — page 1 of the search above. */
export const CASE_PAGE_WA_2024_CIVIL = {
  Results: {
    Message: 'Working',
    QueryRows: '87',
    QueryID: '429',
    PageNo: '1',
    Cases: [
      {
        CaseNumber: '05-2024-0043',
        CaseName: 'Blue Falls USA LLC (NOW)',
        CaseCategoryCode: 'AFR',
        CaseCategoryDesc: 'Administrative - Formal',
        CaseStatusCode: 'FOI',
        CaseStatusDesc: 'Final Order Issued',
        PrimaryLaw: 'FIFRA',
        PrimarySection: '12A2N',
        DateFiled: '05/01/2024',
        SettlementDate: '05/01/2024',
        FedPenalty: '$0.00',
        ActivityID: '3603972927',
        CivilCriminalIndicator: 'CI',
        EnfOutcome: 'Final Order No Penalty',
        Lead: 'EPA',
      },
      {
        CaseNumber: '09-2024-0631',
        CaseName: 'Amazon services HFC Denial Letter',
        CaseCategoryCode: 'AFR',
        CaseCategoryDesc: 'Administrative - Formal',
        CaseStatusCode: 'FOI',
        CaseStatusDesc: 'Final Order Issued',
        PrimaryLaw: 'AIM',
        PrimarySection: 'PART84',
        DateFiled: '09/05/2024',
        SettlementDate: '09/05/2024',
        FedPenalty: '$0.00',
        ActivityID: '3604107382',
        CivilCriminalIndicator: 'CI',
        EnfOutcome: 'Final Order No Penalty',
        Lead: 'EPA',
      },
    ],
  },
};

/** Values every violation in DFR_SDWIS_WA5300484 shares. */
const WA5300484_STAGE2 = {
  SourceID: 'WA5300484',
  FederalRule: 'Stage 2 Disinfectants and Disinfection Byproducts Rule',
  StateMCL: null,
};

/** The 02/23/2023 state order ECHO links to each WA5300484 TTHM MCL violation. */
const WA5300484_ORDER = {
  EnforcementDate: '02/23/2023',
  EnforcementType: 'Formal',
  EnforcementActionTypeDesc: 'State Administrative/Compliance Order without penalty issued',
  Agency: 'State',
};

/** A WA5300484 TTHM MCL violation, Archived with the state order. */
const wa5300484Mcl = (id: string, begin: string, end: string, measure: string) => ({
  ...WA5300484_STAGE2,
  CompliancePeriodBeginDate: begin,
  CompliancePeriodEndDate: end,
  ViolationID: id,
  ContaminantName: 'TTHM',
  ViolationCategoryCode: 'MCL',
  ViolationCategoryDesc: 'Maximum Contaminant Level Violation',
  ViolationMeasure: measure,
  FederalMCL: '0.080 mg/L',
  ResolvedDate: end,
  Status: 'Archived',
  EnforcementActions: [WA5300484_ORDER],
});

/**
 * `dfr_rest_services.get_dfr?p_id=WA5300484`, captured 2026-11-01 — a PWSID as `p_id`; ECHO
 * answered byte-for-byte the report it gives for Registry ID 110012873658. SDWA only: the system's
 * whole ViolationsEnforcementActions list (17 violations, in ECHO's order: Archived TTHM MCL rows
 * that carry a ResolvedDate, Resolved monitoring rows with a resolving action, an 11-digit
 * ViolationID). Trimmed to the sections EchoService reads; the NonCompliancePeriod dates and
 * EnforcementId it does not read are dropped, and the shared values above are kept verbatim.
 */
export const DFR_SDWIS_WA5300484 = {
  Results: {
    Message: 'Success',
    RegistryID: '110012873658',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110012873658',
        FacilityName: 'TOWNSHIP 29 WATER ASSOCIATION FACILITY',
        FacilityStreet: 'SCURLOCK RD',
        FacilityCity: 'FREELAND',
        FacilityState: 'WA',
        FacilityZip: '98249',
        FacilityCountyName: 'Island County',
        FacilityFipsCode: '53029',
        FacilityStatus: null,
        Latitude: '48.032484',
        Longitude: '-122.599633',
      },
      {
        EPASystem: 'SDWIS',
        Statute: 'SDWA',
        SourceID: 'WA5300484',
        FacilityName: 'TOWNSHIP 29 WATER ASSOCIATION',
        FacilityStreet: null,
        FacilityCity: null,
        FacilityState: 'WA',
        FacilityZip: null,
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: 'Active',
        Latitude: null,
        Longitude: null,
      },
    ],
    SpatialMetadata: {
      RegistryID: '110012873658',
      Latitude83: '48.032484',
      Longitude83: '-122.599633',
    },
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'SDWA',
          StartDate3Yr: '07/01/2023',
          StartDate5Yr: '07/01/2021',
          EndDate: '06/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'SDWA',
          Inspections: null,
          LastInspection: null,
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '10',
          QtrsInSNC: '0',
          InformalActions: null,
          FormalActions: '1',
          TotalPenalties: '$0',
        },
      ],
    },
    ComplianceHistory: {
      Inspection: [
        {
          Statute: 'SDWA',
          SourceID: 'WA5300484',
          EPASystem: 'SDWIS',
          ActivityType: null,
          InspectionType: 'Sanitary Survey, Complete',
          LeadAgency: 'State',
          Date: '07/06/2022',
          Finding: null,
        },
      ],
    },
    FormalActions: {
      Action: [
        {
          Statute: 'SDWA',
          SourceID: 'WA5300484',
          ActionType: 'State Administrative/Compliance Order without penalty issued',
          LeadAgency: 'State',
          ActionDate: '02/23/2023',
          PenaltyAmount: null,
        },
      ],
    },
    CaseFormalActions: {
      Action: [
        {
          StatuteCode: 'SDWA',
          CaseID: null,
          SourceID: 'SFDW/WA5300484',
          IssueDate: null,
          Settlements: {
            Settlement: [
              { SettlementDate: '02/23/2023', FederalPenalty: null, StateLocalPenalty: null },
            ],
          },
        },
      ],
    },
    TRIHistory: {},
    ViolationsEnforcementActions: {
      Sources: [
        {
          Violations: [
            wa5300484Mcl('3410601', '01/01/2026', '03/31/2026', '148.37 UG/L'),
            {
              ...WA5300484_STAGE2,
              CompliancePeriodBeginDate: '01/01/2026',
              CompliancePeriodEndDate: '03/31/2026',
              ViolationID: '3387042',
              ContaminantName: 'TTHM',
              ViolationCategoryCode: 'MR',
              ViolationCategoryDesc: 'Monitoring and Reporting',
              ViolationMeasure: null,
              FederalMCL: null,
              ResolvedDate: '03/31/2026',
              Status: 'Archived',
              EnforcementActions: [],
            },
            {
              ...WA5300484_STAGE2,
              CompliancePeriodBeginDate: '01/01/2026',
              CompliancePeriodEndDate: '03/31/2026',
              ViolationID: '3386334',
              ContaminantName: 'Total Haloacetic Acids (HAA5)',
              ViolationCategoryCode: 'MR',
              ViolationCategoryDesc: 'Monitoring and Reporting',
              ViolationMeasure: null,
              FederalMCL: null,
              ResolvedDate: '03/31/2026',
              Status: 'Archived',
              EnforcementActions: [],
            },
            wa5300484Mcl('3385819', '10/01/2025', '12/31/2025', '123.65 UG/L'),
            {
              SourceID: 'WA5300484',
              CompliancePeriodBeginDate: '10/01/2025',
              CompliancePeriodEndDate: '12/31/2025',
              ViolationID: '25829961005',
              FederalRule: 'Arsenic Rule',
              ContaminantName: 'Arsenic',
              ViolationCategoryCode: 'MR',
              ViolationCategoryDesc: 'Monitoring and Reporting',
              ViolationMeasure: null,
              StateMCL: null,
              FederalMCL: null,
              ResolvedDate: '10/08/2025',
              Status: 'Resolved',
              EnforcementActions: [
                {
                  EnforcementDate: '10/08/2025',
                  EnforcementType: 'Resolving',
                  EnforcementActionTypeDesc: 'State Compliance achieved',
                  Agency: 'State',
                },
              ],
            },
            wa5300484Mcl('3288537', '07/01/2025', '09/30/2025', '158.53 UG/L'),
            wa5300484Mcl('3261192', '04/01/2025', '06/30/2025', '145.38 UG/L'),
            wa5300484Mcl('3238253', '01/01/2025', '03/31/2025', '128.75 UG/L'),
            wa5300484Mcl('3227730', '10/01/2024', '12/31/2024', '132.83 UG/L'),
            wa5300484Mcl('3171863', '07/01/2024', '09/30/2024', '112.03 UG/L'),
            wa5300484Mcl('3141089', '04/01/2024', '06/30/2024', '108.8 UG/L'),
            wa5300484Mcl('3085545', '10/01/2023', '12/31/2023', '120.7 UG/L'),
            wa5300484Mcl('3085544', '07/01/2023', '09/30/2023', '156.9 UG/L'),
            wa5300484Mcl('3027837', '04/01/2023', '06/30/2023', '173.6 UG/L'),
            wa5300484Mcl('3000617', '01/01/2023', '03/31/2023', '212.7 UG/L'),
            {
              ...WA5300484_STAGE2,
              CompliancePeriodBeginDate: '07/01/2022',
              CompliancePeriodEndDate: '09/30/2022',
              ViolationID: '2849133',
              ContaminantName: 'Total Haloacetic Acids (HAA5)',
              ViolationCategoryCode: 'MR',
              ViolationCategoryDesc: 'Monitoring and Reporting',
              ViolationMeasure: null,
              FederalMCL: null,
              ResolvedDate: '09/30/2022',
              Status: 'Resolved',
              EnforcementActions: [
                {
                  EnforcementDate: '12/30/2022',
                  EnforcementType: 'Resolving',
                  EnforcementActionTypeDesc: 'State Compliance achieved',
                  Agency: 'State',
                },
              ],
            },
            {
              ...WA5300484_STAGE2,
              CompliancePeriodBeginDate: '07/01/2022',
              CompliancePeriodEndDate: '09/30/2022',
              ViolationID: '2849132',
              ContaminantName: 'TTHM',
              ViolationCategoryCode: 'MR',
              ViolationCategoryDesc: 'Monitoring and Reporting',
              ViolationMeasure: null,
              FederalMCL: null,
              ResolvedDate: '09/30/2022',
              Status: 'Resolved',
              EnforcementActions: [
                {
                  EnforcementDate: '12/30/2022',
                  EnforcementType: 'Resolving',
                  EnforcementActionTypeDesc: 'State Compliance achieved',
                  Agency: 'State',
                },
              ],
            },
          ],
        },
      ],
    },
  },
};

/** A WA5389080 Lead and Copper Rule monitoring violation: Unaddressed, its compliance period open. */
const wa5389080Lcr = (id: string, begin: string) => ({
  SourceID: 'WA5389080',
  CompliancePeriodBeginDate: begin,
  CompliancePeriodEndDate: null,
  ViolationID: id,
  FederalRule: 'Lead and Copper Rule',
  ContaminantName: 'Lead and Copper Rule',
  ViolationCategoryCode: 'MR',
  ViolationCategoryDesc: 'Monitoring and Reporting',
  ViolationMeasure: null,
  StateMCL: null,
  FederalMCL: null,
  ResolvedDate: null,
  Status: 'Unaddressed',
  EnforcementActions: [],
});

/**
 * `dfr_rest_services.get_dfr?p_id=WA5389080` (Trails West Subdivision, Registry ID 110049537202),
 * captured 2026-11-01. The report lists 899 violations (890 Archived, 9 Unaddressed); this keeps
 * the 9 Unaddressed ones, then the first 3 Archived, in that order — not ECHO's — so a sort is
 * observable. Its FRS record and SpatialMetadata carry no address or coordinates.
 */
export const DFR_SDWIS_WA5389080 = {
  Results: {
    Message: 'Success',
    RegistryID: '110049537202',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110049537202',
        FacilityName: 'TRAILS WEST SUBDIVISION',
        FacilityStreet: null,
        FacilityCity: null,
        FacilityState: 'WA',
        FacilityZip: null,
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: null,
        Latitude: null,
        Longitude: null,
      },
      {
        EPASystem: 'SDWIS',
        Statute: 'SDWA',
        SourceID: 'WA5389080',
        FacilityName: 'TRAILS WEST SUBDIVISION',
        FacilityStreet: null,
        FacilityCity: null,
        FacilityState: 'WA',
        FacilityZip: null,
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: 'Active',
        Latitude: null,
        Longitude: null,
      },
    ],
    SpatialMetadata: {},
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'SDWA',
          StartDate3Yr: '07/01/2023',
          StartDate5Yr: '07/01/2021',
          EndDate: '06/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'SDWA',
          Inspections: null,
          LastInspection: null,
          CurrentStatus: 'Enforcement Priority',
          QtrsInNC: '12',
          QtrsInSNC: '12',
          InformalActions: null,
          FormalActions: null,
          TotalPenalties: null,
        },
      ],
    },
    ComplianceHistory: {
      Inspection: [
        {
          Statute: 'SDWA',
          SourceID: 'WA5389080',
          EPASystem: 'ICIS',
          ActivityType: 'Offsite Record Review',
          InspectionType: 'Desk Audit',
          LeadAgency: 'EPA',
          Date: '09/24/2025',
          Finding: null,
        },
      ],
    },
    FormalActions: { Action: [] },
    CaseFormalActions: { Action: [] },
    TRIHistory: {},
    ViolationsEnforcementActions: {
      Sources: [
        {
          Violations: [
            wa5389080Lcr('2679696', '01/01/2026'),
            wa5389080Lcr('2561067', '07/01/2025'),
            wa5389080Lcr('2504723', '01/01/2025'),
            wa5389080Lcr('2254751', '07/01/2022'),
            wa5389080Lcr('2296784', '01/01/2022'),
            wa5389080Lcr('2136425', '07/01/2021'),
            wa5389080Lcr('2182580', '01/01/2021'),
            wa5389080Lcr('2018225', '07/01/2020'),
            wa5389080Lcr('2079479', '01/01/2020'),
            {
              SourceID: 'WA5389080',
              CompliancePeriodBeginDate: '06/01/2026',
              CompliancePeriodEndDate: '06/30/2026',
              ViolationID: '3410828',
              FederalRule: 'Revised Total Coliform Rule',
              ContaminantName: 'Revised Total Coliform Rule',
              ViolationCategoryCode: 'MON',
              ViolationCategoryDesc: 'Monitoring Violation',
              ViolationMeasure: null,
              StateMCL: null,
              FederalMCL: null,
              ResolvedDate: '06/30/2026',
              Status: 'Archived',
              EnforcementActions: [],
            },
            {
              SourceID: 'WA5389080',
              CompliancePeriodBeginDate: '05/01/2026',
              CompliancePeriodEndDate: '05/31/2026',
              ViolationID: '3407387',
              FederalRule: 'Revised Total Coliform Rule',
              ContaminantName: 'Revised Total Coliform Rule',
              ViolationCategoryCode: 'MON',
              ViolationCategoryDesc: 'Monitoring Violation',
              ViolationMeasure: null,
              StateMCL: null,
              FederalMCL: null,
              ResolvedDate: '05/31/2026',
              Status: 'Archived',
              EnforcementActions: [],
            },
            {
              SourceID: 'WA5389080',
              CompliancePeriodBeginDate: '04/01/2026',
              CompliancePeriodEndDate: '06/30/2026',
              ViolationID: '26027632326',
              FederalRule: 'Synthetic Organic Chemicals',
              ContaminantName: 'Pentachlorophenol',
              ViolationCategoryCode: 'MR',
              ViolationCategoryDesc: 'Monitoring and Reporting',
              ViolationMeasure: null,
              StateMCL: null,
              FederalMCL: null,
              ResolvedDate: '06/30/2026',
              Status: 'Archived',
              EnforcementActions: [],
            },
          ],
        },
      ],
    },
  },
};

/**
 * `sdw_rest_services.get_systems?output=JSON&p_st=WA&p_systyp=NTNCWS&p_cs=H,M,O,P,S&responseset=1000`,
 * captured 2026-11-01. SDW echoes no QueryParameters.
 */
export const SDW_SYSTEMS_WA_NTNCWS_CURRENT = {
  Results: {
    Message: 'Success',
    Version: 'SDWA v2020-02-05 1500',
    QueryRows: '21',
    IndianCountryRows: '6',
    SVRows: '5',
    CVRows: '21',
    V3Rows: '21',
    FEARows: '1',
    InfFEARows: '2',
    INSPRows: '18',
    BadSystemIDs: null,
    QueryID: '71',
  },
};

/**
 * `sdw_rest_services.get_qid?output=JSON&qid=71&pageno=1&qcolumns=2,57` — the 21 rows above, in
 * ECHO's PWSName order. Six are under EPA Region 10 primacy (PWSID prefix `10`); `1053AA941`,
 * `WA53AE369`, and `WA53AA761` show a PWSID's last seven characters are not all digits.
 */
export const SDW_PAGE_WA_NTNCWS_CURRENT = {
  Results: {
    Message: 'Working',
    QueryRows: '21',
    QueryID: '71',
    PageNo: '1',
    WaterSystems: [
      { PWSName: 'Columbia Generating Station', PWSId: 'WA5392024', CurrVioFlag: '1' },
      { PWSName: 'DAMMAN SCHOOL', PWSId: 'WA5317765', CurrVioFlag: '1' },
      { PWSName: 'Gig Harbor Academy', PWSId: 'WA5364920', CurrVioFlag: '1' },
      { PWSName: 'Grandview Farms Pasco - Dodd Rd', PWSId: 'WA5309701', CurrVioFlag: '1' },
      { PWSName: 'HERITAGE UNIVERSITY WATER SYSTEM', PWSId: '1053AA941', CurrVioFlag: '1' },
      { PWSName: 'Industrial Development Complex', PWSId: 'WA5392023', CurrVioFlag: '1' },
      { PWSName: 'KLINGEMAN WELL', PWSId: 'WA5307443', CurrVioFlag: '1' },
      { PWSName: 'LUCKY EAGLE CASINO', PWSId: '105300094', CurrVioFlag: '1' },
      { PWSName: 'MURPHY ELMA VENEER', PWSId: 'WA5308305', CurrVioFlag: '1' },
      { PWSName: 'NEW LIFE CHRISTIAN CENTER', PWSId: 'WA5304020', CurrVioFlag: '1' },
      { PWSName: 'PACE INTERNATIONAL', PWSId: '105327112', CurrVioFlag: '1' },
      { PWSName: 'PERRY', PWSId: 'WA5367045', CurrVioFlag: '1' },
      { PWSName: 'Project Cougar', PWSId: 'WA53AE369', CurrVioFlag: '1' },
      { PWSName: 'RIVER ROCK TOBACCO AND FUEL', PWSId: '105338114', CurrVioFlag: '1' },
      { PWSName: 'Rainier Christian School', PWSId: 'WA5351295', CurrVioFlag: '1' },
      { PWSName: 'SAND HILL ELEMENTARY', PWSId: 'WA5360381', CurrVioFlag: '1' },
      { PWSName: 'SNOQUALMIE VALLEY LAND COMPANY INC', PWSId: 'WA5381073', CurrVioFlag: '1' },
      { PWSName: 'STILLAGUAMISH NATURAL RESOURCES', PWSId: '105338116', CurrVioFlag: '1' },
      { PWSName: 'STILLAGUAMISH VILLAGE', PWSId: '105338118', CurrVioFlag: '1' },
      { PWSName: 'TROPHY LAKE GOLF COURSE', PWSId: 'WA53AA761', CurrVioFlag: '1' },
      { PWSName: 'WHIDBEY INSTITUTE', PWSId: 'WA5305235', CurrVioFlag: '1' },
    ],
  },
};

/**
 * `sdw_rest_services.get_systems?output=JSON&p_pid=<ZIP 59901's 194 PWSIDs>&p_cs=H,M,O,P,S`,
 * captured 2026-11-01: three of the 194 have a current violation.
 */
export const SDW_SYSTEMS_ZIP_59901_CURRENT = {
  Results: {
    Message: 'Success',
    Version: 'SDWA v2020-02-05 1500',
    QueryRows: '3',
    IndianCountryRows: '0',
    SVRows: '0',
    CVRows: '3',
    V3Rows: '3',
    FEARows: '0',
    InfFEARows: '1',
    INSPRows: '3',
    BadSystemIDs: null,
    QueryID: '161',
  },
};

/**
 * `case_rest_services.get_case_info?p_case_number=03-2014-7010&responseset=5` (2026-11-01) — a
 * one-row match ECHO answers inline, with the full default row. Map and summary counts trimmed.
 */
export const CASE_INFO_03_2014_7010_INLINE = {
  Results: {
    Message: 'Success',
    QueryID: '951',
    QueryRows: '1',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_name_type', QV: 'ANY' },
      { QP: 'p_case_number', QV: '03-2014-7010' },
      { QP: 'responseset', QV: '5' },
      { QP: 'mapset', QV: '2000' },
    ],
    Cases: [
      {
        CaseNumber: '03-2014-7010',
        CaseName:
          'HOME INSURANCE COMPANY (SHARON STEEL CORP FARRELL WORKS DISPOSAL AREA)(NC)(LEAD)',
        CaseCategoryCode: 'JDC',
        CaseCategoryDesc: 'Judicial',
        CaseStatusCode: 'FOE',
        CaseStatusDesc: 'Final Order Entered',
        DOJDocketNmbr: '90-11-3-06663/2',
        CourtDocketNumber: '18-195',
        PrimaryLaw: 'CERCLA',
        PrimarySection: '107A',
        DateFiled: '09/05/2018',
        SettlementDate: '03/26/2019',
        FedPenalty: '$0.00',
        SEPCost: '$0.00',
        PrimaryNAICSCode: '324199',
        ActivityID: '3400293561',
        TotalCompActionAmt: '$0.00',
        SettlementCnt: '1',
        TribalLandFlag: null,
        ProsecutionSummaryID: null,
        CivilCriminalIndicator: 'CI',
        DateLodged: '03/26/2019',
        DateClosed: null,
        EnfOutcome: null,
        CostRecovery: '$27,044,146.00',
        Lead: 'EPA',
        StateLocPenaltyAmt: '$0.00',
      },
    ],
  },
};

/**
 * `case_rest_services.get_case_info?p_state=WA&p_civil_criminal_indicator=CR&responseset=2`
 * (2026-11-01). Summary counts and cluster output trimmed.
 */
export const CASE_INFO_WA_CRIMINAL = {
  Results: {
    Message: 'Success',
    QueryID: '14',
    QueryRows: '114',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_name_type', QV: 'ANY' },
      { QP: 'p_state', QV: 'WA' },
      { QP: 'p_civil_criminal_indicator', QV: 'CR' },
      { QP: 'responseset', QV: '2' },
      { QP: 'mapset', QV: '2000' },
    ],
  },
};

/** `case_rest_services.get_qid?qid=14&pageno=1` — page 1 of the search above: null status and money columns. */
export const CASE_PAGE_WA_CRIMINAL = {
  Results: {
    Message: 'Working',
    QueryRows: '114',
    QueryID: '14',
    PageNo: '1',
    Cases: [
      {
        CaseNumber: 'CR_1270',
        CaseName: 'Ilias Ntais, Irika Maritime SA',
        CaseCategoryCode: null,
        CaseCategoryDesc: 'Criminal',
        CaseStatusCode: null,
        CaseStatusDesc: null,
        DOJDocketNmbr: null,
        CourtDocketNumber: null,
        PrimaryLaw: 'MARPOL',
        PrimarySection: '33 U.S.C. 1908(a)',
        DateFiled: '11/03/2006',
        SettlementDate: '01/23/2007',
        FedPenalty: null,
        SEPCost: null,
        PrimaryNAICSCode: null,
        ActivityID: null,
        TotalCompActionAmt: null,
        SettlementCnt: null,
        TribalLandFlag: null,
        ProsecutionSummaryID: '1270',
        CivilCriminalIndicator: 'CR',
        DateLodged: null,
        DateClosed: null,
        EnfOutcome: null,
        CostRecovery: null,
        Lead: 'EPA',
        StateLocPenaltyAmt: null,
      },
      {
        CaseNumber: 'CR_1383',
        CaseName: 'Donn Herron',
        CaseCategoryCode: null,
        CaseCategoryDesc: 'Criminal',
        CaseStatusCode: null,
        CaseStatusDesc: null,
        DOJDocketNmbr: null,
        CourtDocketNumber: null,
        PrimaryLaw: 'TITLE 18',
        PrimarySection: '18 U.S.C. 1001',
        DateFiled: '06/03/2003',
        SettlementDate: '10/15/2003',
        FedPenalty: null,
        SEPCost: null,
        PrimaryNAICSCode: null,
        ActivityID: null,
        TotalCompActionAmt: null,
        SettlementCnt: null,
        TribalLandFlag: null,
        ProsecutionSummaryID: '1383',
        CivilCriminalIndicator: 'CR',
        DateLodged: null,
        DateClosed: null,
        EnfOutcome: null,
        CostRecovery: null,
        Lead: 'EPA',
        StateLocPenaltyAmt: null,
      },
    ],
  },
};

/**
 * `case_rest_services.get_case_report?p_id=03-2014-7010` (2026-11-01) — a CERCLA cost-recovery
 * case naming 7 Registry IDs across 11 Facilities rows in six states. ProgramLinks (77 rows) and
 * EnfConFacilities (11) cut to their first rows; EJScreenURL and Over80CountUS dropped from
 * facility rows.
 */
export const CASE_REPORT_03_2014_7010 = {
  Results: {
    Message: 'Success',
    CaseInformation: {
      ActivityId: '3400293561',
      CaseNumber: '03-2014-7010',
      CaseName: 'HOME INSURANCE COMPANY (SHARON STEEL CORP FARRELL WORKS DISPOSAL AREA)(NC)(LEAD)',
      CaseType: 'JDC',
      CaseStatus: 'Final Order Entered',
      CaseStatusDate: '03/26/2019',
      RegionalDocketNumber: '18-195',
      DOJDocketNumber: '90-11-3-06663/2',
      Lead: 'EPA',
      ReliefSought: 'Cost Recovery',
      EnforcementOutcome: null,
      HeadquartersDivision: null,
      Branch: null,
      ResultVolDisclosure: 'No',
      MultiMediaCase: null,
      EnforcementType: 'Bankruptcy',
      TotalFederalPenalty: '$0',
      TotalStatePenalty: '$0',
      PenaltyCollected: '$0',
      TotalSEPCost: '$0',
      TotalComplianceActionCost: '$0',
      TotalCostRecovery: '$27,044,146',
      CaseSummary:
        'On March 26, 2019, after a period of public comment, the Liquidation Court (Superior Court of the State of New Hampshire, Merrimack County, Case Number 03-E-0106) entered an order approving the proposed multi-regional Settlement Agreement between the U.S., on behalf of EPA, the Navy, DOI and NOAA, and the Insurance Commissioner of the State of New Hampshire, in his capacity as the  Liquidator of The Home Insurance Company, in connection with the CERCLA liability of its insured, Sharon Steel Corporation, for the Sharon Steel (Farrell Works Disposal Area) Superfund Site; the settlement proceeds will be used to fund cleanup at the Site, located in the vicinity of the City of Farrell, Mercer County, Pennsylvania, which cleanup is estimated at $36 million. The Agreement provides for a total allowed claim of over $27 million, with $16 million of that total allocated to the Site.  This is a direct implementation claim for the federal government which arises under the State of New Hampshire?s receivership statute and the Federal Priorities Act. ',
      Violations: null,
    },
    LawsAndSections: [
      { Law: 'CERCLA', Sections: '107A: Cost Recovery', Programs: 'Cost Recovery/Financial' },
    ],
    Citations: [],
    ProgramLinks: [
      { FRSNumber: '110009259729', Program: 'ICIS', ProgramID: '3601131366' },
      { FRSNumber: '110009259729', Program: 'ICIS', ProgramID: '3400053150' },
    ],
    Facilities: [
      {
        FRSNumber: '110009259729',
        FacilityName: 'LOWER DUWAMISH WATERWAY',
        FacilityAddress: 'RK 2.5 TO RK 10.8',
        FacilityCity: 'SEATTLE',
        FacilityState: 'WA',
        FacilityZip: '98168',
        SICCodes: null,
        NAICSCodes: '331111',
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '41027',
      },
      {
        FRSNumber: '110009259729',
        FacilityName: 'LOWER DUWAMISH WATERWAY',
        FacilityAddress: 'RK 2.5 TO RK 10.8',
        FacilityCity: 'SEATTLE',
        FacilityState: 'WA',
        FacilityZip: '98168',
        SICCodes: null,
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'SEMS',
        ProgramId: 'WA0002329803',
      },
      {
        FRSNumber: '110009281767',
        FacilityName: 'PETROLEUM PRODUCTS CORP.',
        FacilityAddress: '14000 BLOCK PEMBROKE ROAD',
        FacilityCity: 'PEMBROKE PARK',
        FacilityState: 'FL',
        FacilityZip: '33024',
        SICCodes: null,
        NAICSCodes: '331111',
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '3601131367',
      },
      {
        FRSNumber: '110009281767',
        FacilityName: 'PETROLEUM PRODUCTS CORP.',
        FacilityAddress: '14000 BLOCK PEMBROKE ROAD',
        FacilityCity: 'PEMBROKE PARK',
        FacilityState: 'FL',
        FacilityZip: '33024',
        SICCodes: null,
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'SEMS',
        ProgramId: 'FLD980798698',
      },
      {
        FRSNumber: '110013802572',
        FacilityName: "LEE'S LANE LANDFILL",
        FacilityAddress: 'LEES LN @ OHIO RIV',
        FacilityCity: 'LOUISVILLE',
        FacilityState: 'KY',
        FacilityZip: '40216',
        SICCodes: null,
        NAICSCodes: '331111',
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '3601131366',
      },
      {
        FRSNumber: '110013802572',
        FacilityName: "LEE'S LANE LANDFILL",
        FacilityAddress: 'LEES LN @ OHIO RIV',
        FacilityCity: 'LOUISVILLE',
        FacilityState: 'KY',
        FacilityZip: '40216',
        SICCodes: null,
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'SEMS',
        ProgramId: 'KYD980557052',
      },
      {
        FRSNumber: '110015665528',
        FacilityName: 'U.S. OIL RECOVERY',
        FacilityAddress: '400 N RICHEY ST',
        FacilityCity: 'PASADENA',
        FacilityState: 'TX',
        FacilityZip: '77506',
        SICCodes: null,
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'SEMS',
        ProgramId: 'TXN000607093',
      },
      {
        FRSNumber: '110015665528',
        FacilityName: 'U.S. OIL RECOVERY',
        FacilityAddress: '400 N. RICHEY ST.',
        FacilityCity: 'PASADENA',
        FacilityState: 'TX',
        FacilityZip: '77506',
        SICCodes: null,
        NAICSCodes: '331111',
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '1000005122',
      },
      {
        FRSNumber: '110025329829',
        FacilityName: 'SHARON STEEL CORP (FARRELL WORKS DISPOSAL AREA)',
        FacilityAddress: '300 OHIO STREET',
        FacilityCity: 'HERMITAGE',
        FacilityState: 'PA',
        FacilityZip: '16159',
        SICCodes: null,
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'SEMS',
        ProgramId: 'PAD001933175',
      },
      {
        FRSNumber: '110033144817',
        FacilityName: 'SHARON STEEL CORP STEEL DIV',
        FacilityAddress: '15 ROEMER BLVD',
        FacilityCity: 'FARRELL',
        FacilityState: 'PA',
        FacilityZip: '16121',
        SICCodes: null,
        NAICSCodes: '331513',
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '3400053150',
      },
      {
        FRSNumber: '110070408553',
        FacilityName: 'SAN GABRIEL VALLEY AREA 2',
        FacilityAddress: 'SUNSET & SAN BERNARDINO FRWY',
        FacilityCity: 'BALDWIN PARK',
        FacilityState: 'CA',
        FacilityZip: '91706',
        SICCodes: null,
        NAICSCodes: '331111',
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '3601131351',
      },
    ],
    Defendants: [
      { DefendantName: 'HOME INSURANCE COMPANY', NamedInComplaint: 'Y', NamedInSettlement: 'Y' },
    ],
    CaseMilestones: [
      { Event: 'Referred To Headquarters', ActualDate: '09/26/2014' },
      { Event: 'Referred To Dept Of Justice', ActualDate: '09/29/2014' },
      { Event: 'Enforcement Action Data Entered', ActualDate: '09/30/2014' },
      { Event: 'Complaint Filed With Court', ActualDate: '09/05/2018' },
      { Event: 'Final Order Entered', ActualDate: '03/26/2019' },
      { Event: 'Final Order Lodged', ActualDate: '03/26/2019' },
    ],
    Pollutants: [
      { PollutantName: 'Arsenic', ChemicalAbstractNumber: '7440382' },
      { PollutantName: 'Barium', ChemicalAbstractNumber: '7440393' },
      { PollutantName: 'Cadmium', ChemicalAbstractNumber: '7440439' },
      { PollutantName: 'Chromium', ChemicalAbstractNumber: '7440473' },
      { PollutantName: 'Lead', ChemicalAbstractNumber: '7439921' },
    ],
    NonPrimaryLaws: [],
    RelatedActivities: [],
    EnforcementConclusions: [
      {
        EnforcementConclusionId: '3600139220',
        EnforcementConclusionNmbr: '1',
        EnforcementConclusionType:
          'Consent Decree or Court Order Resolving a Civil Judicial Action',
        EnforcementConclusionName:
          'HOME INSURANCE COMPANY (SHARON STEEL CORP FARRELL WORKS DISPOSAL AREA)',
        FacilitiesInSettlement:
          '110009259729, 110009281767, 110013802572, 110015665528, 110025329829, 110033144817, 110070408553',
        SettlementEnteredDate: '03/26/2019',
        SettlementLodgedDate: '03/26/2019',
        FederalPenalty: '$0',
        StatePenalty: null,
        SEPCost: null,
        ComplianceActionCost: '$0',
        EnforcementActionClosedDate: null,
        ActualTerminationDate: null,
        CostRecovery: '$27,044,146',
        PollutantReductions: [],
        ComplianceSchedules: [],
        ComplyingActions: [],
        SupplementalEnvironmentalProjects: [],
        EnfConFacilities: [
          {
            FacilityFRSID: '110009259729',
            FacilityName: 'LOWER DUWAMISH WATERWAY',
            FacilityAddress: 'RK 2.5 TO RK 10.8',
            FacilityCity: 'SEATTLE',
            FacilityState: 'WA',
            FacilityZip: '98168',
            SICCodes: null,
            NAICSCodes: '331111',
            ProgramID: '41027',
            ProgramSystem: 'ICIS',
            FacilityNoLongerExists: 'N',
          },
          {
            FacilityFRSID: '110009259729',
            FacilityName: 'LOWER DUWAMISH WATERWAY',
            FacilityAddress: 'RK 2.5 TO RK 10.8',
            FacilityCity: 'SEATTLE',
            FacilityState: 'WA',
            FacilityZip: '98168',
            SICCodes: null,
            NAICSCodes: null,
            ProgramID: 'WA0002329803',
            ProgramSystem: 'SEMS',
            FacilityNoLongerExists: 'N',
          },
        ],
        EnfConNPDESViolationsCount: '0',
        EnfConNPDESViolationsDownloadURL:
          'https://echodata.epa.gov/echo/case_rest_services.npdesvioenfconcl_download?p_enf_concl_id=3600139220',
        EnfConNPDESViolations: [],
      },
    ],
    CAEDDocuments: [],
  },
};

/**
 * `case_rest_services.get_case_report?p_id=10-2026-0276` (2026-11-01) — an EPA-led administrative
 * CWA order with two defendants, complying actions, and a pollutant reduction. EJScreenURL and
 * Over80CountUS dropped from facility rows.
 */
export const CASE_REPORT_10_2026_0276 = {
  Results: {
    Message: 'Success',
    CaseInformation: {
      ActivityId: '3605142896',
      CaseNumber: '10-2026-0276',
      CaseName: 'OLYMPIC PIPELINE',
      CaseType: 'AFR',
      CaseStatus: 'Final Order Issued',
      CaseStatusDate: '09/30/2026',
      RegionalDocketNumber: null,
      DOJDocketNumber: null,
      Lead: 'EPA',
      ReliefSought: 'Injunctive Relief',
      EnforcementOutcome: 'Final Order No Penalty',
      HeadquartersDivision: null,
      Branch: null,
      ResultVolDisclosure: 'No',
      MultiMediaCase: null,
      EnforcementType: 'CWA 309A AO For Compliance',
      TotalFederalPenalty: '$0',
      TotalStatePenalty: '$0',
      PenaltyCollected: '$0',
      TotalSEPCost: '$0',
      TotalComplianceActionCost: '$843,500',
      TotalCostRecovery: '$0',
      CaseSummary:
        'On September 30, 2026, Region 10 issued an administrative order on consent to Olympic Pipe Line Company LLC and BP Pipelines (North America) Inc. for a spill from the Olympic Pipeline.  Beginning on December 9, 2023, gasoline was released from pressure transmitter tubing connected to the mainline pipe of the pipeline near Conway, WA.  Corrosion of a fitting on the pressure transmitter tubing caused the release of 21,168 gallons of gasoline into a subterranean valve station vault, which overflowed.  Gasoline flowed downhill over agricultural land into Hill Ditch (also known as Carpenter Creek). Hill Ditch has documented use of winter steelhead, summer steelhead, kokanee, coho and coastal/resident cutthroat trout, and is gradient accessible to pink, chum and Chinook salmon. The Respondents spent more than $52 million to clean up the spill. To prevent future spills, the Respondents agreed to develop and implement vault inspection procedures to identify corrosion, develop and implement a leak detection and improvement plan, and hire additional staff with expertise in leak detection. The estimated cost of implementing this injunctive relief is $843,500.',
      Violations: 'Oil Spill Violation Under CWA/OPA',
    },
    LawsAndSections: [
      { Law: 'CWA', Sections: '311B: Oil & Hazardous Substances Discharge', Programs: 'Spills' },
    ],
    Citations: [],
    ProgramLinks: [{ FRSNumber: '110071860973', Program: 'ICIS', ProgramID: '3601735460' }],
    Facilities: [
      {
        FRSNumber: '110071860973',
        FacilityName: 'BP OLYMPIC PIPELINE',
        FacilityAddress: ',',
        FacilityCity: 'MOUNT VERNON',
        FacilityState: 'WA',
        FacilityZip: '98274',
        SICCodes: '4612',
        NAICSCodes: '486110',
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '3601735460',
      },
    ],
    Defendants: [
      {
        DefendantName: 'BP Pipelines (North America) Inc.',
        NamedInComplaint: 'Y',
        NamedInSettlement: 'Y',
      },
      {
        DefendantName: 'Olympic Pipe Line Company LLC',
        NamedInComplaint: 'Y',
        NamedInSettlement: 'Y',
      },
    ],
    CaseMilestones: [
      { Event: 'Enforcement Action Data Entered', ActualDate: '09/03/2026' },
      { Event: 'Complaint Filed/Proposed Order', ActualDate: '09/30/2026' },
      { Event: 'Final Order Issued', ActualDate: '09/30/2026' },
    ],
    Pollutants: [{ PollutantName: 'Gasoline', ChemicalAbstractNumber: '86290815' }],
    NonPrimaryLaws: [],
    RelatedActivities: [],
    EnforcementConclusions: [
      {
        EnforcementConclusionId: '3600613803',
        EnforcementConclusionNmbr: '1',
        EnforcementConclusionType: 'Administrative Compliance Orders',
        EnforcementConclusionName: 'OLYMPIC PIPELINE',
        FacilitiesInSettlement: '110071860973',
        SettlementEnteredDate: '09/30/2026',
        SettlementLodgedDate: null,
        FederalPenalty: '$0',
        StatePenalty: null,
        SEPCost: null,
        ComplianceActionCost: '$843,500',
        EnforcementActionClosedDate: null,
        ActualTerminationDate: null,
        CostRecovery: '$0',
        PollutantReductions: [
          {
            ComplyingActionId: '3600098147',
            EnvironmentalImpactId: '3600072949',
            SEPId: null,
            Pollutant: 'Gasoline',
            AnnualAmount: '21,168',
            Units: 'gal',
            PollutantUnitDescription: 'Gallons',
            Media: 'Land',
            ComplyingActionType: 'Plan Implementation',
            ComplyingActionCategory: 'Prevention of Future Releases',
            EnvironmentalBenefitMetric: 'Volume of Oil Spills Prevented (gallons)',
            SEPorComp: 'C',
          },
        ],
        ComplianceSchedules: [],
        ComplyingActions: [
          {
            ComplyingActionId: '3600098141',
            ComplyingActionType: 'WEM',
            ComplyingActionDescription: 'Environmental Management Review',
            ComplyingActionCategory: 'Work Practices',
          },
          {
            ComplyingActionId: '3600098142',
            ComplyingActionType: 'WRP',
            ComplyingActionDescription: 'Reporting',
            ComplyingActionCategory: 'Work Practices',
          },
          {
            ComplyingActionId: '3600098143',
            ComplyingActionType: 'WWP',
            ComplyingActionDescription: 'Work Practices',
            ComplyingActionCategory: 'Work Practices',
          },
          {
            ComplyingActionId: '3600098144',
            ComplyingActionType: 'WTA',
            ComplyingActionDescription: 'Training',
            ComplyingActionCategory: 'Work Practices',
          },
          {
            ComplyingActionId: '3600098145',
            ComplyingActionType: 'WPL',
            ComplyingActionDescription: 'Planning',
            ComplyingActionCategory: 'Work Practices',
          },
          {
            ComplyingActionId: '3600098146',
            ComplyingActionType: 'WMO',
            ComplyingActionDescription: 'Monitoring',
            ComplyingActionCategory: 'Work Practices',
          },
          {
            ComplyingActionId: '3600098147',
            ComplyingActionType: 'XPI',
            ComplyingActionDescription: 'Plan Implementation',
            ComplyingActionCategory: 'Prevention of Future Releases',
          },
        ],
        SupplementalEnvironmentalProjects: [],
        EnfConFacilities: [
          {
            FacilityFRSID: '110071860973',
            FacilityName: 'BP OLYMPIC PIPELINE',
            FacilityAddress: ',',
            FacilityCity: 'MOUNT VERNON',
            FacilityState: 'WA',
            FacilityZip: '98274',
            SICCodes: '4612',
            NAICSCodes: '486110',
            ProgramID: '3601735460',
            ProgramSystem: 'ICIS',
            FacilityNoLongerExists: 'N',
          },
        ],
        EnfConNPDESViolationsCount: '0',
        EnfConNPDESViolationsDownloadURL:
          'https://echodata.epa.gov/echo/case_rest_services.npdesvioenfconcl_download?p_enf_concl_id=3600613803',
        EnfConNPDESViolations: [],
      },
    ],
    CAEDDocuments: [],
  },
};

/**
 * `case_rest_services.get_case_report?p_id=WA-100446` (2026-11-01) — a state-led order with no
 * defendants. Its conclusion's ComplianceSchedules (67 rows) cut to the first two; EJScreenURL and
 * Over80CountUS dropped from facility rows.
 */
export const CASE_REPORT_WA_100446 = {
  Results: {
    Message: 'Success',
    CaseInformation: {
      ActivityId: '3400023378',
      CaseNumber: 'WA-100446',
      CaseName: 'Admin Order Amendment',
      CaseType: 'AFR',
      CaseStatus: 'Final Order Issued',
      CaseStatusDate: '05/02/2011',
      RegionalDocketNumber: null,
      DOJDocketNumber: null,
      Lead: 'State',
      ReliefSought: null,
      EnforcementOutcome: null,
      HeadquartersDivision: null,
      Branch: null,
      ResultVolDisclosure: 'No',
      MultiMediaCase: null,
      EnforcementType: 'State CWA Non Penalty AO',
      TotalFederalPenalty: '$0',
      TotalStatePenalty: '$0',
      PenaltyCollected: '$0',
      TotalSEPCost: '$0',
      TotalComplianceActionCost: '$0',
      TotalCostRecovery: '$0',
      CaseSummary: null,
      Violations: null,
    },
    LawsAndSections: [
      { Law: 'CWA', Sections: 'OTHER: Violations not covered elsewhere', Programs: 'Base Program' },
    ],
    Citations: [],
    ProgramLinks: [{ FRSNumber: '110015554425', Program: 'NPDES', ProgramID: 'WA0021083' }],
    Facilities: [
      {
        FRSNumber: '110015554425',
        FacilityName: 'VADER STP',
        FacilityAddress: 'SOUTH END OF A STREET',
        FacilityCity: 'VADER',
        FacilityState: 'WA',
        FacilityZip: '98593-0178',
        SICCodes: null,
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'NPDES',
        ProgramId: 'WA0021083',
      },
    ],
    Defendants: [],
    CaseMilestones: [
      { Event: 'Final Order Issued', ActualDate: '05/02/2011' },
      { Event: 'Enforcement Action Data Entered', ActualDate: '12/06/2012' },
    ],
    Pollutants: [],
    NonPrimaryLaws: [{ StatuteCode: 'CWA', LawSectionCode: 'OTHER' }],
    RelatedActivities: [],
    EnforcementConclusions: [
      {
        EnforcementConclusionId: '3400000008',
        EnforcementConclusionNmbr: '1',
        EnforcementConclusionType: 'Administrative Compliance Orders',
        EnforcementConclusionName: 'Admin Order Amendment',
        FacilitiesInSettlement: '110015554425',
        SettlementEnteredDate: '05/02/2011',
        SettlementLodgedDate: null,
        FederalPenalty: '$0',
        StatePenalty: null,
        SEPCost: null,
        ComplianceActionCost: '$0',
        EnforcementActionClosedDate: null,
        ActualTerminationDate: null,
        CostRecovery: '$0',
        PollutantReductions: [],
        ComplianceSchedules: [
          {
            FacilityFRSID: '110015554425',
            Program: 'NPDES',
            ProgamId: 'WA0021083',
            ScheduleId: '3600000600',
            ScheduleNumber: '11',
            ScheduleCommentText: 'Progress Reports',
            ScheduleEventId: '3600000700',
            ScheduleEventDescription: 'Implement Corrective Actions',
            ScheduleDate: '07/15/2011',
            ActualDate: '08/01/2011',
            EventAmount: null,
          },
          {
            FacilityFRSID: '110015554425',
            Program: 'NPDES',
            ProgamId: 'WA0021083',
            ScheduleId: '3600000600',
            ScheduleNumber: '11',
            ScheduleCommentText: 'Progress Reports',
            ScheduleEventId: '3600000708',
            ScheduleEventDescription: 'Implement Corrective Actions',
            ScheduleDate: '10/15/2011',
            ActualDate: '10/10/2011',
            EventAmount: null,
          },
        ],
        ComplyingActions: [],
        SupplementalEnvironmentalProjects: [],
        EnfConFacilities: [
          {
            FacilityFRSID: '110015554425',
            FacilityName: 'VADER STP',
            FacilityAddress: 'SOUTH END OF A STREET',
            FacilityCity: 'VADER',
            FacilityState: 'WA',
            FacilityZip: '98593-0178',
            SICCodes: null,
            NAICSCodes: null,
            ProgramID: 'WA0021083',
            ProgramSystem: 'NPDES',
            FacilityNoLongerExists: 'N',
          },
        ],
        EnfConNPDESViolationsCount: '0',
        EnfConNPDESViolationsDownloadURL:
          'https://echodata.epa.gov/echo/case_rest_services.npdesvioenfconcl_download?p_enf_concl_id=3400000008',
        EnfConNPDESViolations: [],
      },
    ],
    CAEDDocuments: [],
  },
};

/**
 * `case_rest_services.get_case_report?p_id=06-2001-0066` (2026-11-01) — a judicial CAA case with
 * two Supplemental Environmental Projects. Facilities (21 rows), ProgramLinks, and EnfConFacilities
 * cut to their first rows; CaseSummary, EJScreenURL, and Over80CountUS dropped.
 */
export const CASE_REPORT_06_2001_0066 = {
  Results: {
    Message: 'Success',
    CaseInformation: {
      ActivityId: '40969',
      CaseNumber: '06-2001-0066',
      CaseName: 'AIR LIQUIDE AMERICA CORPORATION(NC)(LEAD)',
      CaseType: 'JDC',
      CaseStatus: 'Closed',
      CaseStatusDate: '05/01/2017',
      RegionalDocketNumber: 'H-01-2073',
      DOJDocketNumber: '90-5-2-1-07132',
      Lead: 'EPA',
      ReliefSought: 'Injunctive Relief, Penalty',
      EnforcementOutcome: 'Final Order With Penalty',
      HeadquartersDivision: 'AIR',
      Branch: '6RC-E',
      ResultVolDisclosure: 'No',
      MultiMediaCase: 'No',
      EnforcementType: 'Civil Judicial Action',
      TotalFederalPenalty: '$4,500,000',
      TotalStatePenalty: '$0',
      PenaltyCollected: '$4,500,000',
      TotalSEPCost: '$500,000',
      TotalComplianceActionCost: '$12,000,000',
      TotalCostRecovery: '$0',
      Violations: 'Stratosperic Ozone Protection Violation',
    },
    LawsAndSections: [
      {
        Law: 'CAA',
        Sections: '608: National Recycling & Emission Reduction Program',
        Programs: 'Recycling & Emission Reduction Programs',
      },
    ],
    Citations: [{ Title: '40CFR', Part: '82', Section: '166(K)' }],
    ProgramLinks: [
      { FRSNumber: '110000449818', Program: 'ICIS', ProgramID: '2504' },
      { FRSNumber: '110000449818', Program: 'ICIS', ProgramID: '14559' },
    ],
    Facilities: [
      {
        FRSNumber: '110000449818',
        FacilityName: 'AIR LIQUIDE AMERICA CORPORATION',
        FacilityAddress: '57805 EVERGREEN ROAD',
        FacilityCity: 'PLAQUEMINE',
        FacilityState: 'LA',
        FacilityZip: '70764',
        SICCodes: '2813',
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '24212',
      },
      {
        FRSNumber: '110000458166',
        FacilityName: 'AIR LIQUIDE AMERICA CORPORATION',
        FacilityAddress: '722 FM 1845',
        FacilityCity: 'LONGVIEW',
        FacilityState: 'TX',
        FacilityZip: '756038402',
        SICCodes: '2813',
        NAICSCodes: null,
        FacilityNoLongerExists: 'N',
        ProgramAcronym: 'ICIS',
        ProgramId: '27181',
      },
    ],
    Defendants: [
      {
        DefendantName: 'AIR LIQUIDE AMERICA CORPORATION',
        NamedInComplaint: 'Y',
        NamedInSettlement: 'Y',
      },
    ],
    CaseMilestones: [
      { Event: 'Enforcement Action Data Entered', ActualDate: '11/29/2000' },
      { Event: 'Referred To Dept Of Justice', ActualDate: '12/11/2000' },
      { Event: 'Complaint Filed With Court', ActualDate: '05/21/2001' },
      { Event: 'Final Order Lodged', ActualDate: '05/21/2001' },
      { Event: 'Final Order Entered', ActualDate: '06/21/2001' },
      { Event: 'Concluded', ActualDate: '10/17/2001' },
      { Event: 'Enforcement Action Closed', ActualDate: '05/01/2017' },
    ],
    Pollutants: [
      { PollutantName: 'HCFC [hydrochlorofluorocarbons]', ChemicalAbstractNumber: null },
    ],
    NonPrimaryLaws: [],
    RelatedActivities: [
      {
        SourceID: null,
        CaseNumber: '06-2001-0066',
        ActivityID: '69998',
        ActivityName: 'AIR LIQUIDE AMERICA CORPORATION',
        ResponsePolicyCode: null,
        ActivityTypeCode: 'CMD',
        Description: 'Case File',
        ActualDate: null,
        CaaViolationReportFlag: 'N',
      },
    ],
    EnforcementConclusions: [
      {
        EnforcementConclusionId: '28857',
        EnforcementConclusionNmbr: '1',
        EnforcementConclusionType:
          'Consent Decree or Court Order Resolving a Civil Judicial Action',
        EnforcementConclusionName: 'AIR LIQUIDE AMERICA CORPORATION(NC)(LEAD)',
        FacilitiesInSettlement:
          '110000449818, 110000528082, 110001412597, 110001435395, 110001934934, 110002003091, 110009525139, 110010617975, 110012539244, 110013431152',
        SettlementEnteredDate: '06/21/2001',
        SettlementLodgedDate: '05/21/2001',
        FederalPenalty: '$4,500,000',
        StatePenalty: null,
        SEPCost: '$500,000',
        ComplianceActionCost: '$12,000,000',
        EnforcementActionClosedDate: '05/01/2017',
        ActualTerminationDate: '05/01/2017',
        CostRecovery: '$0',
        PollutantReductions: [
          {
            ComplyingActionId: '2600805814',
            EnvironmentalImpactId: '9767',
            SEPId: null,
            Pollutant: 'HCFC [hydrochlorofluorocarbons]',
            AnnualAmount: '15',
            Units: 'tons',
            PollutantUnitDescription: 'Tons',
            Media: 'Air',
            ComplyingActionType: 'Migrated Data (Direct)',
            ComplyingActionCategory: 'Direct Environmental Reduction',
            EnvironmentalBenefitMetric: null,
            SEPorComp: 'C',
          },
        ],
        ComplianceSchedules: [],
        ComplyingActions: [
          {
            ComplyingActionId: '15454',
            ComplyingActionType: 'IPC',
            ComplyingActionDescription:
              'Migrated Industrial/Municipal Process Change (Includes Flow Reduction)',
            ComplyingActionCategory: 'Direct Environmental Reduction',
          },
          {
            ComplyingActionId: '2600054890',
            ComplyingActionType: 'USE',
            ComplyingActionDescription: 'Migrated Use Reduction',
            ComplyingActionCategory: 'Direct Environmental Reduction',
          },
          {
            ComplyingActionId: '2600805814',
            ComplyingActionType: 'MDD',
            ComplyingActionDescription: 'Migrated Data (Direct)',
            ComplyingActionCategory: 'Direct Environmental Reduction',
          },
        ],
        SupplementalEnvironmentalProjects: [
          {
            Category: 'EPP',
            Description: 'Emergency Planning and Preparedness',
            SEPId: '2424',
            SEPText:
              'Donate and deed property to Fire Protection District No. Two of Ward Four of Calcasieu Parish for construction of a new two-bay fire and emergency response station.',
            SEPAmount: '$78,000',
          },
          {
            Category: 'PRD',
            Description: 'Pollution Reduction',
            SEPId: '2425',
            SEPText:
              'Donate and deed parcel of land to be used as  green space  to Calcasieu Parish.  Land located in EJ community will not be developed for industrial use.',
            SEPAmount: '$422,000',
          },
        ],
        EnfConFacilities: [
          {
            FacilityFRSID: '110000449818',
            FacilityName: 'AIR LIQUIDE AMERICA CORPORATION',
            FacilityAddress: '57805 EVERGREEN ROAD',
            FacilityCity: 'PLAQUEMINE',
            FacilityState: 'LA',
            FacilityZip: '70764',
            SICCodes: '2813',
            NAICSCodes: null,
            ProgramID: '24212',
            ProgramSystem: 'ICIS',
            FacilityNoLongerExists: 'N',
          },
        ],
        EnfConNPDESViolationsCount: '0',
        EnfConNPDESViolationsDownloadURL:
          'https://echodata.epa.gov/echo/case_rest_services.npdesvioenfconcl_download?p_enf_concl_id=28857',
        EnfConNPDESViolations: [],
      },
    ],
    CAEDDocuments: [],
  },
};

/** `case_rest_services.get_case_report?p_id=99-9999-9999` — HTTP 200, a top-level Error and no Results. */
export const CASE_REPORT_INVALID = {
  Error: { ErrorMessage: 'Case Number or Activity Id 99-9999-9999 is invalid.' },
};

/** `case_rest_services.get_crcase_report?p_id=1270` (2026-12-25) — WA MARPOL case, 2 defendants, 3 proceedings, 1 location. */
export const CRCASE_REPORT_1270 = {
  Results: {
    Message: 'Success',
    CRCaseInformation: {
      CaseIdentifier: '1270',
      FiscalYear: '2007',
      Statutes: 'MARPOL Protocol - Prevention of Pollution from Ships',
      Citations: '33 U.S.C. 1908(a)',
      CaseSummary:
        "The Motor Vessel, Irika, was a 623 foot long Panamanian flagged, ocean-going bulk carrier, operated by Irika Maritime, a Greek shipping company.  An inspection revealed that the ship's Oil Record Book (ORB) was falsified in order to conceal illegal discharges of oily sludge directly into the ocean.  The discharge was caused by a flexible hose being used to bypass pollution prevention equipment.",
    },
    CRDefendants: [
      {
        Name: 'Ilias Ntais',
        DefendantType: 'Principal Defendant',
        District: 'W.D.',
        State: 'WA',
        DocketNumber: 'CR06-5661RBL',
      },
      {
        Name: 'Irika Maritime SA',
        DefendantType: 'Defendant',
        District: 'W.D.',
        State: 'WA',
        DocketNumber: 'CR06-5661RBL',
      },
    ],
    CRDetails: [
      {
        DetailDate: '03-NOV-06',
        DetailDesc:
          'The defendants were charged in an Information with one count each of violating MARPOL {33 U.S.C. 1908(a)}.  They pled guilty to the charges.',
        DetailCitations: '33 U.S.C. 1908(a)',
      },
      {
        DetailDate: '12-DEC-06',
        DetailDesc:
          'Ntais was sentenced to pay a $100 special assessment fee and a $2,500 federal fine.',
        DetailCitations: null,
      },
      {
        DetailDate: '23-JAN-07',
        DetailDesc:
          'The company was sentenced to 48 months probation, ordered to pay a $400 special assessment fee; $500,000 in federal fines and a $250,000 community service fine - $125,000 deposited into the Columbia River Estuarine Coastal Fund and $125,000 desposited into the Puget Sound Marine Conservation Fund.',
        DetailCitations: null,
      },
    ],
    Locations: [
      {
        City: null,
        State: 'WA',
        County: null,
        Zip: null,
        EPARegion: '10',
        Latitude: '45.6435',
        Longitude: '-122.7023',
      },
    ],
  },
};

/** `case_rest_services.get_crcase_report?p_id=200` (2026-12-25) — null Statutes, empty defendants, 1986 dates, all-null location. */
export const CRCASE_REPORT_200 = {
  Results: {
    Message: 'Success',
    CRCaseInformation: {
      CaseIdentifier: '200',
      FiscalYear: '1986',
      Statutes: null,
      Citations: '33 U.S.C. 1344, 33 U.S.C. 1346, 33 U.S.C. 1319(c)(1)(A), 18 U.S.C. 1001',
      CaseSummary:
        'Dredged spoils were allegedly discharged into Lake Washington Ship Canal, and Army Corps of Engineers investigator falsely informed that large dredging pump was used not to dredge but for removal of silt cloud.  **See related case summary in FY88**',
    },
    CRDefendants: [],
    CRDetails: [
      {
        DetailDate: '08-MAY-86',
        DetailDesc:
          '57-count indictment filed charging Individual #1 and the company each with one count false statements [18 U.S.C. 1001] and 56 counts willfully and negligently discharging pollutants without permit in violation of Clean Water Act,  301(a), 309(c)(1) and 404 [33 U.S.C. 1311(a), 1319(c)(1) and 1344].',
        DetailCitations: '33 U.S.C. 1346, 33 U.S.C. 1319(c)(1)(A), 18 U.S.C. 1001, 33 U.S.C. 1344',
      },
      {
        DetailDate: '01-AUG-86',
        DetailDesc:
          "The defendants' motion to dismiss false statement count was granted based on  Exculpatory No  doctrine.",
        DetailCitations: null,
      },
      {
        DetailDate: '07-AUG-86',
        DetailDesc:
          'After four days of trial, court ordered judgment of acquittal on all remaining counts for each defendant.',
        DetailCitations: null,
      },
    ],
    Locations: [
      {
        City: null,
        State: null,
        County: null,
        Zip: null,
        EPARegion: null,
        Latitude: null,
        Longitude: null,
      },
    ],
  },
};

/** `case_rest_services.get_crcase_report?p_id=1053` (2026-12-25) — null Citations, 1999→2000 proceedings. */
export const CRCASE_REPORT_1053 = {
  Results: {
    Message: 'Success',
    CRCaseInformation: {
      CaseIdentifier: '1053',
      FiscalYear: '2000',
      Statutes: 'Clean Water Act',
      Citations: null,
      CaseSummary:
        "In the spring of 1998, the defendants conspired to submit a bid on behalf of WTSO and two false bids from dummy corporations to the Avoyelles Parish Sheriff's Office.  The bids were submitted in an attempt to secure a contract to work on the parish prison's wastewater treatment systems.  Darnell St. Romain conducted the day-to-day operations of the closely held company.  Julie St. Romain was in charge of the company's fiances and acted as the Baton Rouge office administrator.  Marc McCulley was the general manager of WTSO and was scheduled to be replaced a month after the forgeries were submitted.",
    },
    CRDefendants: [
      {
        Name: 'Darnell P. St. Romain',
        DefendantType: 'Principal Defendant',
        District: 'M.D.',
        State: 'LA',
        DocketNumber: '12-99-208 SEC V',
      },
      {
        Name: 'Marc C. McCulley',
        DefendantType: 'Defendant',
        District: 'M.D.',
        State: 'LA',
        DocketNumber: '12-99-208 SEC V',
      },
      {
        Name: 'Julie D. St. Romain',
        DefendantType: 'Defendant',
        District: 'M.D.',
        State: 'LA',
        DocketNumber: '12-99-208 SEC V',
      },
      {
        Name: 'WTSO',
        DefendantType: 'Defendant',
        District: 'M.D.',
        State: 'LA',
        DocketNumber: '12-99-208 SEC V',
      },
    ],
    CRDetails: [
      {
        DetailDate: '09-DEC-99',
        DetailDesc:
          'The defendants were all indicted on five counts of violating state environmental statutes.',
        DetailCitations: null,
      },
      {
        DetailDate: '14-JUL-00',
        DetailDesc:
          "The defendants pled guilty to two counts of violating state statutes.  The St. Romains and McCulley were all sentenced to 12 months probation, ordered to perform 25 hours of community service and pay a $300 state fine.  WTSO was sentenced to 36 months probation, ordered to pay $2,000 in restitution, $1,000 going to the Southern Environmental Enforcement Network (SEEN) and the other $1,000 going to the EPST Baton Rouge District Attorney's office for the cost of prosecution.  WTSO was also sentenced to pay a $10,000 federal fine.",
        DetailCitations: null,
      },
    ],
    Locations: [
      {
        City: null,
        State: 'LA',
        County: null,
        Zip: null,
        EPARegion: '06',
        Latitude: '30.2751',
        Longitude: '-91.0715',
      },
    ],
  },
};

/** `case_rest_services.get_crcase_report?p_id=1105` (2026-12-25) — 2 locations (LA, MS), dates crossing 1998→2001. */
export const CRCASE_REPORT_1105 = {
  Results: {
    Message: 'Success',
    CRCaseInformation: {
      CaseIdentifier: '1105',
      FiscalYear: '2000',
      Statutes: 'Resource Conservation and Recovery Act, Clean Water Act',
      Citations:
        '33 U.S.C. 1311(a), 42 U.S.C. 6928(e), 18 U.S.C. 1001, 42 U.S.C. 7413(c)(2)(B), 18 U.S.C. 371',
      CaseSummary:
        'The defendants, between April 1995 and May 1996, engaged in a conspiracy to violate numerous environmental statutes and made false statements to the Mississippi Department of Environmental Quality.  The conspiracy was the unpermitted discharge of benzene and other pollutants into the Mississippi River and Hatcher Bayou south of Vicksburg and the release of benzene into the air.  In sufficient quantities, benzene is acutely toxic and is a cause of cancer.',
    },
    CRDefendants: [
      {
        Name: 'Donald A. Mullins, Sr.',
        DefendantType: 'Principal Defendant',
        District: 'S.D.',
        State: 'MS',
        DocketNumber: '5:98CR15BrN-001',
      },
      {
        Name: 'Barrett Refining Corp.',
        DefendantType: 'Defendant',
        District: 'S.D.',
        State: 'MS',
        DocketNumber: '5:99CR11BrS-001',
      },
      {
        Name: 'John R. Cooke',
        DefendantType: 'Defendant',
        District: 'W.D.',
        State: 'LA',
        DocketNumber: '99-50089-01',
      },
      {
        Name: 'M & S Petroleum, Inc.',
        DefendantType: 'Defendant',
        District: 'S.D.',
        State: 'MS',
        DocketNumber: '5:98CR15BrN-001',
      },
    ],
    CRDetails: [
      {
        DetailDate: '27-AUG-98',
        DetailDesc:
          'Mullins, Cooke and M&S Petroleum were each indicted on numerous felony counts of violating the CWA {33 U.S.C. 1319(c)(2)(A) - knowingly violates}; RCRA {42 U.S.C. 6928(d)(2)(A) - knowingly treats, stores or disposes of a hazardous waste ... without a permit}; CAA {42 U.S.C. 7413(c)(2)(B) - knowingly fails to notify and (c)(1) - knowingly violates} and violations of 18 U.S.C. 371 {conspiracy} and 18 U.S.C. 1001 {making false statements}.',
        DetailCitations:
          '18 U.S.C. 371, 42 U.S.C. 7413(c)(2)(B), 18 U.S.C. 1001, 33 U.S.C. 1311(a), 42 U.S.C. 6928(e)',
      },
      {
        DetailDate: '22-FEB-99',
        DetailDesc:
          'M&S Petroleum pled guilty to one felony count charge conspiracy.  Mullins pled guilty to one felony count charge for making false statements.',
        DetailCitations: null,
      },
      {
        DetailDate: '23-FEB-99',
        DetailDesc:
          'A superceding 10 count felony indictment was returned against Cooke, charging conspiracy, RCRA violations, CWA violations and making false material statements.',
        DetailCitations: null,
      },
      {
        DetailDate: '08-JUL-99',
        DetailDesc:
          'After a two week jury trial, Cooke was found guilty of all 10 felonies listed in the indictment.',
        DetailCitations: null,
      },
      {
        DetailDate: '25-OCT-99',
        DetailDesc:
          'Cooke was sentenced to 29 months incarceration, 36 months supervised probation, ordered to pay a $1,000 special assessment fee and a $5,000 fine.  Cooke appealed his conviction and sentencing.Mullins was sentenced to 36 months supervised release, ordered to serve 150 hours of community service and pay a special assessment fee of $50. M & S Petroleum was sentenced to 60 months supervised probation, ordered to pay a $200 special assessment fee and $25,000 in restitution.Barrett Refining waived indictment, entered a plea of guilty and was sentenced to 36 months supervised probation, a $200 special assessment fee and a $25,000 fine.',
        DetailCitations: null,
      },
      {
        DetailDate: '01-MAR-01',
        DetailDesc:
          "The U.S. Fifth Circuit Court of Appeals affirmed John R. Cooke's criminal conviction and sentencing.",
        DetailCitations: null,
      },
    ],
    Locations: [
      {
        City: null,
        State: 'LA',
        County: null,
        Zip: null,
        EPARegion: '06',
        Latitude: '32.35244',
        Longitude: '-90.8777',
      },
      {
        City: null,
        State: 'MS',
        County: null,
        Zip: null,
        EPARegion: '04',
        Latitude: '32.35244',
        Longitude: '-90.8777',
      },
    ],
  },
};

/** `case_rest_services.get_crcase_report?p_id=999999` (2026-12-25) — HTTP 200, top-level Error and no Results. */
export const CRCASE_REPORT_INVALID_999999 = {
  Error: { ErrorMessage: 'Prosecution Summary Id 999999 is invalid.' },
};

/** `sdw_rest_services.get_qid?qid=161&pageno=1` — the three rows, cut to the columns qcolumns=2,57 returns. */
export const SDW_PAGE_ZIP_59901_CURRENT = {
  Results: {
    Message: 'Working',
    QueryRows: '3',
    QueryID: '161',
    PageNo: '1',
    WaterSystems: [
      { PWSName: 'HOLBROOK ESTATES', PWSId: 'MT0005154', CurrVioFlag: '1' },
      { PWSName: 'ROLLINS RESTAURANT  RV PARK', PWSId: 'MT0001027', CurrVioFlag: '1' },
      { PWSName: 'SKY RANCH WATER ASSOCIATION', PWSId: 'MT0004198', CurrVioFlag: '1' },
    ],
  },
};

/**
 * `get_dfr?p_id=110017848105` (2026-11-16): its effluent, RCRA, and CAA compliance sections, cut to
 * the cells EchoService reads (null cells, Mnth cells, and RCRA Status rows dropped).
 */
export const DFR_BOEING_COMPLIANCE_SECTIONS_110017848105 = {
  CWAEffluentComplianceEXP: {
    Header: {
      Qtr1Start: '07/01/2023',
      Qtr1End: '09/30/2023',
      Qtr2Start: '10/01/2023',
      Qtr2End: '12/31/2023',
      Qtr3Start: '01/01/2024',
      Qtr3End: '03/31/2024',
      Qtr4Start: '04/01/2024',
      Qtr4End: '06/30/2024',
      Qtr5Start: '07/01/2024',
      Qtr5End: '09/30/2024',
      Qtr6Start: '10/01/2024',
      Qtr6End: '12/31/2024',
      Qtr7Start: '01/01/2025',
      Qtr7End: '03/31/2025',
      Qtr8Start: '04/01/2025',
      Qtr8End: '06/30/2025',
      Qtr9Start: '07/01/2025',
      Qtr9End: '09/30/2025',
      Qtr10Start: '10/01/2025',
      Qtr10End: '12/31/2025',
      Qtr11Start: '01/01/2026',
      Qtr11End: '03/31/2026',
      Qtr12Start: '04/01/2026',
      Qtr12End: '06/30/2026',
      Qtr13Start: '07/01/2026',
      Qtr13End: '11/13/2026',
    },
    Sources: [
      {
        Parameters: [
          {
            SourceID: 'WAR314396',
            ParameterCode: '01042',
            ParameterName: 'Copper, total [as Cu]',
            DischargePoint: 'P33 - 01',
            MonitoringLocation: 'See Comments',
            MeasurementType: 'NMth',
            Qtr10Value: '1061%',
          },
        ],
      },
    ],
  },
  RCRACompliance: {
    Sources: [
      {
        Violations: [
          {
            SourceID: 'WAD009256819',
            ViolationType: '262.A',
            Violation: 'Generators - General',
            Agency: 'WA',
            Qtr5Status: '03/27/2025',
            Qtr6Status: '05/23/2025',
            RCRAViolReportURL:
              'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5002&p_viol_determined_by_agency=S',
          },
          {
            SourceID: 'WAD009256819',
            ViolationType: '262.A',
            Violation: 'Generators - General',
            Agency: 'WA',
            Qtr5Status: '03/27/2025',
            Qtr6Status: '05/23/2025',
            RCRAViolReportURL:
              'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5003&p_viol_determined_by_agency=S',
          },
          {
            SourceID: 'WAD009256819',
            ViolationType: '262.A',
            Violation: 'Generators - General',
            Agency: 'WA',
            Qtr5Status: '03/27/2025',
            Qtr6Status: '05/23/2025',
            RCRAViolReportURL:
              'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5004&p_viol_determined_by_agency=S',
          },
          {
            SourceID: 'WAD009256819',
            ViolationType: '262.A',
            Violation: 'Generators - General',
            Agency: 'WA',
            Qtr5Status: '03/27/2025',
            Qtr6Status: '04/30/2025',
            RCRAViolReportURL:
              'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5005&p_viol_determined_by_agency=S',
          },
          {
            SourceID: 'WAD009256819',
            ViolationType: '279.C',
            Violation: 'Used Oil - Generators',
            Agency: 'WA',
            Qtr5Status: '03/27/2025',
            Qtr6Status: '04/15/2025',
            RCRAViolReportURL:
              'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5006&p_viol_determined_by_agency=S',
          },
          {
            SourceID: 'WAD009256819',
            ViolationType: '279.C',
            Violation: 'Used Oil - Generators',
            Agency: 'WA',
            Qtr5Status: '03/27/2025',
            Qtr6Status: '04/08/2025',
            RCRAViolReportURL:
              'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5007&p_viol_determined_by_agency=S',
          },
          {
            SourceID: 'WAD009256819',
            ViolationType: 'XXS',
            Violation: 'State Statute or Regulation',
            Agency: 'WA',
            Qtr5Status: '03/27/2025-03/27/2025',
            RCRAViolReportURL:
              'https://echo.epa.gov/violation-report?p_id=WAD009256819&p_viol_activity_location=WA&p_viol_seq=5008&p_viol_determined_by_agency=S',
          },
        ],
      },
      { Violations: [] },
    ],
  },
  AirCompliance: {
    Sources: [
      { HPVProgramsPollutants: [] },
      { HPVProgramsPollutants: [] },
      { HPVProgramsPollutants: [] },
    ],
  },
};

/**
 * Effluent series from `get_dfr` (2026-11-16), null and Mnth cells dropped: one at 110064598323 whose
 * quarter status switches from R to S, one at 110012150858 of LIMIT VIOLATION cells with no status.
 */
export const DFR_EFFLUENT_SERIES_S_R_AND_LIMIT_VIOLATION = [
  {
    SourceID: 'WV0004707',
    ParameterCode: '34526',
    ParameterName: 'Benzo[a]anthracene',
    DischargePoint: '003 - A',
    MonitoringLocation: 'Effluent Gross',
    MeasurementType: 'Mthly',
    Qtr1Status: 'R',
    Qtr1Value: '7532%',
    Qtr2Status: 'R',
    Qtr2Value: '16216%',
    Qtr3Status: 'R',
    Qtr3Value: '12005%',
    Qtr4Status: 'R',
    Qtr4Value: '269%',
    Qtr6Status: 'R',
    Qtr6Value: '50%',
    Qtr8Status: 'S',
    Qtr8Value: '1299%',
    Qtr9Status: 'S',
    Qtr9Value: '114%',
    Qtr10Status: 'S',
    Qtr10Value: '140%',
    Qtr11Status: 'S',
    Qtr11Value: '3%',
    Qtr12Status: 'S',
    Qtr12Value: '343%',
  },
  {
    SourceID: 'CO0049056',
    ParameterCode: 'TKP3B',
    ParameterName: 'Static Renewal 7 Day Chronic Ceriodaphnia dubia',
    DischargePoint: '001 - X',
    MonitoringLocation: 'See Comments',
    MeasurementType: 'Neither',
    Qtr1Value: 'LIMIT VIOLATION',
    Qtr2Value: 'LIMIT VIOLATION',
    Qtr3Value: 'LIMIT VIOLATION',
    Qtr4Value: 'LIMIT VIOLATION',
    Qtr5Value: 'LIMIT VIOLATION',
    Qtr6Value: 'LIMIT VIOLATION',
    Qtr7Value: 'LIMIT VIOLATION',
    Qtr8Value: 'LIMIT VIOLATION',
    Qtr9Value: 'LIMIT VIOLATION',
    Qtr10Value: 'LIMIT VIOLATION',
    Qtr11Value: 'LIMIT VIOLATION',
    Qtr12Value: 'LIMIT VIOLATION',
  },
];

/**
 * RCRA violations from `get_dfr?p_id=110000459995` (2026-11-16), null cells dropped, one per cell
 * shape: two dated quarters, open ("--->" to the last quarter), one range cell, dated-open-dated.
 */
export const DFR_RCRA_VIOLATION_SHAPES_110000459995 = [
  {
    SourceID: 'TXD077603371',
    ViolationType: '262.D',
    Violation: 'Generators - Records/Reporting',
    Agency: 'TX',
    Qtr2Status: '06/03/2024',
    Qtr3Status: '07/18/2024',
    RCRAViolReportURL:
      'https://echo.epa.gov/violation-report?p_id=TXD077603371&p_viol_activity_location=TX&p_viol_seq=21&p_viol_determined_by_agency=S',
  },
  {
    SourceID: 'TXD077603371',
    ViolationType: 'XXS',
    Violation: 'State Statute or Regulation',
    Agency: 'TX',
    Qtr2Status: '06/04/2024',
    Qtr3Status: '--->',
    Qtr4Status: '--->',
    Qtr5Status: '--->',
    Qtr6Status: '--->',
    Qtr7Status: '--->',
    Qtr8Status: '--->',
    Qtr9Status: '--->',
    Qtr10Status: '--->',
    Qtr11Status: '--->',
    Qtr12Status: '--->',
    RCRAViolReportURL:
      'https://echo.epa.gov/violation-report?p_id=TXD077603371&p_viol_activity_location=TX&p_viol_seq=22&p_viol_determined_by_agency=S',
  },
  {
    SourceID: 'TXD077603371',
    ViolationType: 'XXS',
    Violation: 'State Statute or Regulation',
    Agency: 'TX',
    Qtr2Status: '06/04/2024-06/14/2024',
    RCRAViolReportURL:
      'https://echo.epa.gov/violation-report?p_id=TXD077603371&p_viol_activity_location=TX&p_viol_seq=25&p_viol_determined_by_agency=S',
  },
  {
    SourceID: 'TXR000081205',
    ViolationType: '279.E',
    Violation: 'Used Oil - Transporter and Transfer Facility',
    Agency: 'UT',
    Qtr5Status: '03/25/2025',
    Qtr6Status: '--->',
    Qtr7Status: '08/26/2025',
    RCRAViolReportURL:
      'https://echo.epa.gov/violation-report?p_id=TXR000081205&p_viol_activity_location=UT&p_viol_seq=320&p_viol_determined_by_agency=S',
  },
];

/**
 * High Priority Violations from `get_dfr` (2026-11-16), null cells dropped: two resolved at
 * 110008170237, identical but for ViolationActivityID.
 */
export const DFR_HPV_RESOLVED_110008170237 = [
  {
    SourceID: 'TX0000004803900041',
    ERPType: 'HPV',
    AirPrograms: 'CAATVP',
    AirPollutants: 'FACIL',
    Qtr1Status: '11/17/2017',
    Qtr2Status: '--->',
    Qtr3Status: '--->',
    Qtr4Status: '--->',
    Qtr5Status: '--->',
    Qtr6Status: '04/02/2025',
    Agency: 'TX',
    ViolationActivityID: '3601295927',
  },
  {
    SourceID: 'TX0000004803900041',
    ERPType: 'HPV',
    AirPrograms: 'CAATVP',
    AirPollutants: 'FACIL',
    Qtr1Status: '11/17/2017',
    Qtr2Status: '--->',
    Qtr3Status: '--->',
    Qtr4Status: '--->',
    Qtr5Status: '--->',
    Qtr6Status: '04/02/2025',
    Agency: 'TX',
    ViolationActivityID: '3601490207',
  },
];

/** The two open High Priority Violations at 110059763536 (2026-11-16). */
export const DFR_HPV_OPEN_110059763536 = [
  {
    SourceID: 'TX0000004816700001',
    ERPType: 'HPV',
    AirPrograms: 'CAATVP',
    AirPollutants: 'FACIL',
    Qtr1Status: '09/08/2008',
    Qtr2Status: '--->',
    Qtr3Status: '--->',
    Qtr4Status: '--->',
    Qtr5Status: '--->',
    Qtr6Status: '--->',
    Qtr7Status: '--->',
    Qtr8Status: '--->',
    Qtr9Status: '--->',
    Qtr10Status: '--->',
    Qtr11Status: '--->',
    Qtr12Status: '--->',
    Agency: 'TX',
    ViolationActivityID: '3603017001',
  },
  {
    SourceID: 'TX0000004816700001',
    ERPType: 'HPV',
    AirPrograms: 'CAATVP',
    AirPollutants: 'FACIL',
    Qtr1Status: '03/05/2007',
    Qtr2Status: '--->',
    Qtr3Status: '--->',
    Qtr4Status: '--->',
    Qtr5Status: '--->',
    Qtr6Status: '--->',
    Qtr7Status: '--->',
    Qtr8Status: '--->',
    Qtr9Status: '--->',
    Qtr10Status: '--->',
    Qtr11Status: '--->',
    Qtr12Status: '--->',
    Agency: 'TX',
    ViolationActivityID: '3603017010',
  },
];

/**
 * `Permits[]` entries from `get_dfr?p_id=110008170237` (2026-11-16), cut to the fields read: the FRS
 * entry, an ICIS ID with nothing else recorded, an ICIS-Air ID, and an expired NPDES permit.
 */
export const DFR_PERMITS_110008170237 = [
  {
    EPASystem: 'FRS',
    Statute: '',
    SourceID: '110008170237',
    FacilityName: 'VORANOL_SPECIALTY POLYURETHANE CHEMICALS (SPC)',
    FacilityStatus: null,
    Universe: '',
    ExpDate: null,
  },
  {
    EPASystem: 'ICIS',
    Statute: '',
    SourceID: '5870098',
    FacilityStatus: null,
    Universe: '',
    ExpDate: null,
  },
  {
    EPASystem: 'ICIS-Air',
    Statute: 'CAA',
    SourceID: 'TX0000004803900041',
    FacilityStatus: 'Operating',
    Universe: 'Major Emissions',
    ExpDate: null,
  },
  {
    EPASystem: 'ICIS-NPDES',
    Statute: 'CWA',
    SourceID: 'TXR1550CA',
    FacilityStatus: 'Terminated; Compliance Tracking Off',
    Universe: 'Non-Major: General Permit Covered Facility',
    ExpDate: '03/04/2023',
  },
];

/**
 * Verbatim `dfr_rest_services.get_dfr?p_id=12345` raw body captured 2026-12-25: ECHO answers
 * unknown 5-, 6-, and 7-digit numeric IDs with HTTP 200 and this trailing-comma JSON sentinel.
 */
export const DFR_EMPTY_MALFORMED_12345 =
  '{\n"Results":{\n"Message":"Success",\n"MultipleFRSFacilities":{\n}\n,\n}\n}';

/** Truncated valid report opening — also starts with an empty MultipleFRSFacilities object. */
export const DFR_TRUNCATED_EMPTY_MULTIPLE_FRS =
  '{"Results":{"Message":"Success","MultipleFRSFacilities":{}';

/**
 * `dfr_rest_services.get_dfr?p_id=MI0002310` (City of Flint, MI) captured 2026-12-25, trimmed to
 * Permits, EnforcementComplianceSummaries, LeadAndCopperRule5Yr, SanitarySurveys, and Notices.
 */
export const DFR_FLINT_MI0002310 = {
  Results: {
    Message: 'Success',
    RegistryID: '110013122281',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110013122281',
        FacilityName: 'FLINT, CITY OF-CEDAR ST RESERVOIR DISINFECTION',
        FacilityStreet: '1101 S SAGINAW ST',
        FacilityCity: 'FLINT',
        FacilityState: 'MI',
        FacilityZip: '48502',
        FacilityCountyName: 'Genesee County',
        FacilityFipsCode: '26049',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
        Latitude: '43.01073',
        Longitude: '-83.686',
      },
      {
        EPASystem: 'SDWIS',
        Statute: 'SDWA',
        SourceID: 'MI0002310',
        FacilityName: 'FLINT, CITY OF',
        FacilityStreet: null,
        FacilityCity: null,
        FacilityState: 'MI',
        FacilityZip: null,
        FacilityCountyName: null,
        FacilityFipsCode: null,
        FacilityStatus: 'Active',
        Universe:
          'OWNER:  Local government, PRIMARY SERVICE AREA DESCRIPTION:  Residential Area, SOURCE: Surface water purchased, TYPE:  Community water system',
        ExpDate: null,
        Latitude: null,
        Longitude: null,
      },
    ],
    EnforcementComplianceSummaries: {
      ProgramDates: [
        {
          Program: 'SDWA',
          StartDate3Yr: '07/01/2023',
          StartDate5Yr: '07/01/2021',
          EndDate: '06/30/2026',
        },
      ],
      Summaries: [
        {
          Statute: 'SDWA',
          Inspections: null,
          LastInspection: null,
          CurrentStatus: 'No Violation Identified',
          QtrsInNC: '2',
          QtrsInSNC: '0',
          InformalActions: '3',
          FormalActions: null,
          Cases: null,
          TotalPenalties: null,
          TotalCasePenalties: null,
        },
      ],
    },
    LeadAndCopperRule5Yr: {
      Sources: [
        {
          SourceID: 'MI0002310',
          PbSampleDates:
            '2021-07-01 - 2021-12-31;2022-01-01 - 2022-06-30;2022-07-01 - 2022-12-31;2023-01-01 - 2023-06-30;2023-07-01 - 2023-12-31;2024-01-01 - 2024-06-30;2024-07-01 - 2024-12-31;2025-01-01 - 2025-06-30;2025-07-01 - 2025-12-31;2026-01-01 - 2026-06-30;',
          CuSampleDates: null,
          LeadSamples: [
            {
              PB90: '.003 mg/L',
              PB90Value: '.003',
              PB90Units: 'mg/L',
              PB90Dates: '2026-01-01 - 2026-06-30',
            },
            {
              PB90: '.006 mg/L',
              PB90Value: '.006',
              PB90Units: 'mg/L',
              PB90Dates: '2025-07-01 - 2025-12-31',
            },
            {
              PB90: '.003 mg/L',
              PB90Value: '.003',
              PB90Units: 'mg/L',
              PB90Dates: '2025-01-01 - 2025-06-30',
            },
            {
              PB90: '.003 mg/L',
              PB90Value: '.003',
              PB90Units: 'mg/L',
              PB90Dates: '2024-07-01 - 2024-12-31',
            },
            {
              PB90: '.001 mg/L',
              PB90Value: '.001',
              PB90Units: 'mg/L',
              PB90Dates: '2024-01-01 - 2024-06-30',
            },
            {
              PB90: '.01 mg/L',
              PB90Value: '.01',
              PB90Units: 'mg/L',
              PB90Dates: '2023-07-01 - 2023-12-31',
            },
            {
              PB90: '.008 mg/L',
              PB90Value: '.008',
              PB90Units: 'mg/L',
              PB90Dates: '2023-01-01 - 2023-06-30',
            },
            {
              PB90: '.009 mg/L',
              PB90Value: '.009',
              PB90Units: 'mg/L',
              PB90Dates: '2022-07-01 - 2022-12-31',
            },
            {
              PB90: '.01 mg/L',
              PB90Value: '.01',
              PB90Units: 'mg/L',
              PB90Dates: '2022-01-01 - 2022-06-30',
            },
            {
              PB90: '.007 mg/L',
              PB90Value: '.007',
              PB90Units: 'mg/L',
              PB90Dates: '2021-07-01 - 2021-12-31',
            },
          ],
          iPB90: '10',
          CopperSamples: [],
          iCU90: '0',
          PbALE: '0.015 mg/L',
          PbALEValue: '0.015',
          PbALEUnits: 'mg/L',
          CuALE: '1.3 mg/L',
          CuALEValue: '1.3',
          CuALEUnits: 'mg/L',
          RuleCode350Viol: '1',
          LeadCopperRuleHealthBasedViol: '1',
          PbViol: '0',
          CuViol: '0',
          LeadAndCopperViol: '1',
        },
      ],
    },
    SanitarySurveys: {
      Sources: [
        {
          SanitarySurvey: [
            {
              SourceID: 'MI0002310',
              VisitDate: '01/21/2026',
              VisitType: 'Sanitary Survey, Complete',
              Agency: 'State',
              DataVerification: 'N',
              Distribution: 'S',
              ManagementOperation: 'M',
              FinishedWaterStorage: 'N',
              OperatorCompliance: 'N',
              OtherEvaluation: 'M',
              Pumps: 'M',
              Security: 'R',
              Source: 'M',
              Financial: 'S',
              Treatment: 'M',
              DataVerificationDesc: 'No deficiencies or recommendations.',
              DistributionDesc: 'Significant deficiencies.',
              ManagementOperationDesc: 'Minor deficiencies.',
              FinishedWaterStorageDesc: 'No deficiencies or recommendations.',
              OperatorComplianceDesc: 'No deficiencies or recommendations.',
              OtherEvaluationDesc: 'Minor deficiencies.',
              PumpsDesc: 'Minor deficiencies.',
              SecurityDesc: 'Recommendations made.',
              SourceDesc: 'Minor deficiencies.',
              FinancialDesc: 'Significant deficiencies.',
              TreatmentDesc: 'Minor deficiencies.',
            },
            {
              SourceID: 'MI0002310',
              VisitDate: '11/06/2023',
              VisitType: 'Sanitary Survey, Complete',
              Agency: 'State Administrative Region',
              DataVerification: 'N',
              Distribution: 'S',
              ManagementOperation: 'S',
              FinishedWaterStorage: 'M',
              OperatorCompliance: 'N',
              OtherEvaluation: 'R',
              Pumps: 'M',
              Security: 'R',
              Source: 'N',
              Financial: 'S',
              Treatment: 'M',
              DataVerificationDesc: 'No deficiencies or recommendations.',
              DistributionDesc: 'Significant deficiencies.',
              ManagementOperationDesc: 'Significant deficiencies.',
              FinishedWaterStorageDesc: 'Minor deficiencies.',
              OperatorComplianceDesc: 'No deficiencies or recommendations.',
              OtherEvaluationDesc: 'Recommendations made.',
              PumpsDesc: 'Minor deficiencies.',
              SecurityDesc: 'Recommendations made.',
              SourceDesc: 'No deficiencies or recommendations.',
              FinancialDesc: 'Significant deficiencies.',
              TreatmentDesc: 'Minor deficiencies.',
            },
          ],
        },
      ],
    },
    Notices: {
      ProgramDates: [{ Program: 'SDWA', StartDate: '07/01/2021', EndDate: '06/30/2026' }],
      Notice: [
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'MI0002310',
          ActionType: 'State Violation/Reminder Notice',
          LeadAgency: 'State',
          NoticeDate: '11/16/2024',
          EnfIdentifier: '750',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'MI0002310',
          ActionType: 'State Public Notification requested',
          LeadAgency: 'State',
          NoticeDate: '10/17/2024',
          EnfIdentifier: '752',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'MI0002310',
          ActionType: 'State Violation/Reminder Notice',
          LeadAgency: 'State',
          NoticeDate: '10/17/2024',
          EnfIdentifier: '751',
          OfficialFlag: 'Y',
        },
      ],
    },
  },
};

/**
 * `dfr_rest_services.get_dfr?p_id=110007182360` (also answered for short numeric ID `38047`,
 * Phillips 66 Sweeny Refinery) captured 2026-12-25: 6 lead samples (incl. 0 mg/L), 1 copper
 * exceedance (1.7026 mg/L), 2 sanitary surveys, and 14 notices (7 CWA OfficialFlag N, 2 RCRA Y,
 * 5 SDWA Y).
 */
export const DFR_PHILLIPS66_110007182360 = {
  Results: {
    Message: 'Success',
    RegistryID: '110007182360',
    Permits: [
      {
        EPASystem: 'FRS',
        Statute: '',
        SourceID: '110007182360',
        FacilityName: 'PHILLIPS 66 CO - SWEENY REFINERY',
        FacilityStreet: '8189 OLD FM 524',
        FacilityCity: 'OLD OCEAN',
        FacilityState: 'TX',
        FacilityZip: '77463',
        FacilityCountyName: 'Brazoria County',
        FacilityFipsCode: '48039',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
        Latitude: '29.075556',
        Longitude: '-95.744722',
      },
      {
        EPASystem: 'ICIS',
        Statute: '',
        SourceID: '38047',
        FacilityStatus: null,
        Universe: '',
        ExpDate: null,
      },
      {
        EPASystem: 'ICIS-NPDES',
        Statute: 'CWA',
        SourceID: 'TX0007536',
        FacilityStatus: 'Effective',
        Universe: 'Major',
        ExpDate: null,
      },
      {
        EPASystem: 'RCRAInfo',
        Statute: 'RCRA',
        SourceID: 'TXD048210645',
        FacilityStatus: 'Active (HPA  )',
        Universe: 'LQG, Legacy TSDF',
        ExpDate: null,
      },
      {
        EPASystem: 'SDWIS',
        Statute: 'SDWA',
        SourceID: 'TX0200237',
        FacilityStatus: 'Active',
        Universe:
          'OWNER:  Private, PRIMARY SERVICE AREA DESCRIPTION:  Industrial/Agricultural, SOURCE: Ground water, TYPE:  Non-Transient non-community system',
        ExpDate: null,
      },
    ],
    EnforcementComplianceSummaries: {
      Summaries: [
        {
          Statute: 'CWA',
          CurrentStatus: 'No Violation Identified',
          InformalActions: null,
        },
        {
          Statute: 'RCRA',
          CurrentStatus: 'Violation',
          InformalActions: '2',
        },
        {
          Statute: 'SDWA',
          CurrentStatus: 'No Violation Identified',
          InformalActions: '5',
        },
      ],
    },
    LeadAndCopperRule5Yr: {
      Sources: [
        {
          SourceID: 'TX0200237',
          PbSampleDates:
            '2020-01-01 - 2022-12-31;2023-01-01 - 2025-12-31;2024-01-01 - 2024-12-31;2025-01-01 - 2025-06-30;2025-07-01 - 2025-12-31;2026-01-01 - 2026-06-30;',
          CuSampleDates: '2025-01-01 - 2025-06-30;',
          LeadSamples: [
            {
              PB90: '.001 mg/L',
              PB90Value: '.001',
              PB90Units: 'mg/L',
              PB90Dates: '2026-01-01 - 2026-06-30',
            },
            {
              PB90: '.0012 mg/L',
              PB90Value: '.0012',
              PB90Units: 'mg/L',
              PB90Dates: '2025-07-01 - 2025-12-31',
            },
            {
              PB90: '.0009 mg/L',
              PB90Value: '.0009',
              PB90Units: 'mg/L',
              PB90Dates: '2025-01-01 - 2025-06-30',
            },
            {
              PB90: '0 mg/L',
              PB90Value: '0',
              PB90Units: 'mg/L',
              PB90Dates: '2024-01-01 - 2024-12-31',
            },
            {
              PB90: '.00046 mg/L',
              PB90Value: '.00046',
              PB90Units: 'mg/L',
              PB90Dates: '2023-01-01 - 2025-12-31',
            },
            {
              PB90: '.000951 mg/L',
              PB90Value: '.000951',
              PB90Units: 'mg/L',
              PB90Dates: '2020-01-01 - 2022-12-31',
            },
          ],
          iPB90: '6',
          CopperSamples: [
            {
              CU90: '1.7026 mg/L',
              CU90Value: '1.7026',
              CU90Units: 'mg/L',
              CU90Dates: '2025-01-01 - 2025-06-30',
            },
          ],
          iCU90: '1',
          PbALE: '0.015 mg/L',
          PbALEValue: '0.015',
          PbALEUnits: 'mg/L',
          CuALE: '1.3 mg/L',
          CuALEValue: '1.3',
          CuALEUnits: 'mg/L',
          RuleCode350Viol: null,
          LeadCopperRuleHealthBasedViol: null,
          PbViol: null,
          CuViol: null,
          LeadAndCopperViol: null,
        },
      ],
    },
    SanitarySurveys: {
      Sources: [
        {
          SanitarySurvey: [
            {
              SourceID: 'TX0200237',
              VisitDate: '12/10/2025',
              VisitType: 'Sanitary Survey, Complete',
              Agency: 'State',
              DataVerification: 'N',
              Distribution: 'N',
              ManagementOperation: 'N',
              FinishedWaterStorage: 'N',
              OperatorCompliance: 'N',
              OtherEvaluation: 'Z',
              Pumps: 'N',
              Security: 'N',
              Source: 'N',
              Financial: 'N',
              Treatment: 'N',
              DataVerificationDesc: 'No deficiencies or recommendations.',
              DistributionDesc: 'No deficiencies or recommendations.',
              ManagementOperationDesc: 'No deficiencies or recommendations.',
              FinishedWaterStorageDesc: 'No deficiencies or recommendations.',
              OperatorComplianceDesc: 'No deficiencies or recommendations.',
              OtherEvaluationDesc: 'Not Applicable',
              PumpsDesc: 'No deficiencies or recommendations.',
              SecurityDesc: 'No deficiencies or recommendations.',
              SourceDesc: 'No deficiencies or recommendations.',
              FinancialDesc: 'No deficiencies or recommendations.',
              TreatmentDesc: 'No deficiencies or recommendations.',
            },
            {
              SourceID: 'TX0200237',
              VisitDate: '07/01/2021',
              VisitType: 'Sanitary Survey, Complete',
              Agency: 'State',
              DataVerification: 'N',
              Distribution: 'N',
              ManagementOperation: 'N',
              FinishedWaterStorage: 'N',
              OperatorCompliance: 'N',
              OtherEvaluation: 'Z',
              Pumps: 'N',
              Security: 'N',
              Source: 'N',
              Financial: 'N',
              Treatment: 'N',
              DataVerificationDesc: 'No deficiencies or recommendations.',
              DistributionDesc: 'No deficiencies or recommendations.',
              ManagementOperationDesc: 'No deficiencies or recommendations.',
              FinishedWaterStorageDesc: 'No deficiencies or recommendations.',
              OperatorComplianceDesc: 'No deficiencies or recommendations.',
              OtherEvaluationDesc: 'Not Applicable',
              PumpsDesc: 'No deficiencies or recommendations.',
              SecurityDesc: 'No deficiencies or recommendations.',
              SourceDesc: 'No deficiencies or recommendations.',
              FinancialDesc: 'No deficiencies or recommendations.',
              TreatmentDesc: 'No deficiencies or recommendations.',
            },
          ],
        },
      ],
    },
    Notices: {
      ProgramDates: [
        { Program: 'CWA', StartDate: '12/19/2021', EndDate: '09/30/2026' },
        { Program: 'RCRA', StartDate: '12/19/2021', EndDate: '12/31/2026' },
        { Program: 'SDWA', StartDate: '07/01/2021', EndDate: '06/30/2026' },
      ],
      Notice: [
        {
          Statute: 'CWA',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'TX0007536',
          ActionType: 'Base Program - No Further Action',
          LeadAgency: 'State',
          NoticeDate: '10/13/2025',
          EnfIdentifier: 'TX-200282107',
          OfficialFlag: 'N',
        },
        {
          Statute: 'CWA',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'TX0007536',
          ActionType: 'Base Program - Phone Call/ EMAIL',
          LeadAgency: 'State',
          NoticeDate: '04/29/2024',
          EnfIdentifier: 'TX-200251792',
          OfficialFlag: 'N',
        },
        {
          Statute: 'CWA',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'TX0007536',
          ActionType: 'Base Program - Phone Call/ EMAIL',
          LeadAgency: 'State',
          NoticeDate: '04/11/2024',
          EnfIdentifier: 'TX-200249325',
          OfficialFlag: 'N',
        },
        {
          Statute: 'CWA',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'TX0007536',
          ActionType: 'Base Program - Phone Call/ EMAIL',
          LeadAgency: 'State',
          NoticeDate: '01/11/2024',
          EnfIdentifier: 'TX-200235674',
          OfficialFlag: 'N',
        },
        {
          Statute: 'CWA',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'TX0007536',
          ActionType: 'Base Program - Phone Call/ EMAIL',
          LeadAgency: 'State',
          NoticeDate: '11/09/2022',
          EnfIdentifier: 'TX-200217535',
          OfficialFlag: 'N',
        },
        {
          Statute: 'CWA',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'TX0007536',
          ActionType: 'Base Program - Phone Call/ EMAIL',
          LeadAgency: 'State',
          NoticeDate: '06/28/2022',
          EnfIdentifier: 'TX-200212745',
          OfficialFlag: 'N',
        },
        {
          Statute: 'CWA',
          EPASystem: 'ICIS-NPDES',
          SourceID: 'TX0007536',
          ActionType: 'Base Program - Phone Call/ EMAIL',
          LeadAgency: 'State',
          NoticeDate: '05/02/2022',
          EnfIdentifier: 'TX-200210483',
          OfficialFlag: 'N',
        },
        {
          Statute: 'RCRA',
          EPASystem: 'RCRAInfo',
          SourceID: 'TXD048210645',
          ActionType: 'WRITTEN INFORMAL',
          LeadAgency: 'State',
          NoticeDate: '08/28/2024',
          EnfIdentifier: '11',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'RCRA',
          EPASystem: 'RCRAInfo',
          SourceID: 'TXD048210645',
          ActionType: 'WRITTEN INFORMAL',
          LeadAgency: 'State',
          NoticeDate: '08/28/2024',
          EnfIdentifier: '12',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'TX0200237',
          ActionType: 'State Violation/Reminder Notice',
          LeadAgency: 'State',
          NoticeDate: '09/03/2025',
          EnfIdentifier: '1129',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'TX0200237',
          ActionType: 'State Public Notification requested',
          LeadAgency: 'State',
          NoticeDate: '09/03/2025',
          EnfIdentifier: '1130',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'TX0200237',
          ActionType: 'State Public Notification received',
          LeadAgency: 'State',
          NoticeDate: '04/11/2023',
          EnfIdentifier: '1127',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'TX0200237',
          ActionType: 'State Public Notification requested',
          LeadAgency: 'State',
          NoticeDate: '04/06/2023',
          EnfIdentifier: '1126',
          OfficialFlag: 'Y',
        },
        {
          Statute: 'SDWA',
          EPASystem: 'SDWIS',
          SourceID: 'TX0200237',
          ActionType: 'State Violation/Reminder Notice',
          LeadAgency: 'State',
          NoticeDate: '04/06/2023',
          EnfIdentifier: '1125',
          OfficialFlag: 'Y',
        },
      ],
    },
  },
};

/**
 * `LeadAndCopperRule5Yr`, `SanitarySurveys`, and `Notices` from `get_dfr?p_id=110017848105`
 * (Boeing Plant 2, non-SDWA) captured 2026-12-25: 11 official notices (8 CAA, 3 RCRA with
 * repeating EnfIdentifier "001").
 */
export const DFR_BOEING_NOTICES_110017848105 = {
  LeadAndCopperRule5Yr: {},
  SanitarySurveys: {},
  Notices: {
    ProgramDates: [
      { Program: 'CAA', StartDate: '12/19/2021', EndDate: '12/31/2026' },
      { Program: 'RCRA', StartDate: '12/19/2021', EndDate: '12/31/2026' },
    ],
    Notice: [
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '09/22/2026',
        EnfIdentifier: 'WAPSCAI000000000000002022',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '01/09/2026',
        EnfIdentifier: 'WAPSCAI000000000000001888',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '08/19/2025',
        EnfIdentifier: 'WAPSCAI000000000000001802',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '03/23/2023',
        EnfIdentifier: 'WAPSCAI000000000000001311',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '12/05/2022',
        EnfIdentifier: 'WAPSCAI000000000000001231',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '05/24/2022',
        EnfIdentifier: 'WAPSCAI000000000000001151',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '05/24/2022',
        EnfIdentifier: 'WAPSCAI000000000000001152',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'CAA',
        EPASystem: 'ICIS-Air',
        SourceID: 'WAPSC0005303321147',
        ActionType: 'Notice of Violation',
        LeadAgency: 'Local',
        NoticeDate: '04/19/2022',
        EnfIdentifier: 'WAPSCAI000000000000001150',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'RCRA',
        EPASystem: 'RCRAInfo',
        SourceID: 'WAD009256819',
        ActionType: 'WRITTEN INFORMAL',
        LeadAgency: 'State',
        NoticeDate: '04/29/2025',
        EnfIdentifier: '001',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'RCRA',
        EPASystem: 'RCRAInfo',
        SourceID: 'WAD980982037',
        ActionType: 'WRITTEN INFORMAL',
        LeadAgency: 'State',
        NoticeDate: '06/15/2023',
        EnfIdentifier: '001',
        OfficialFlag: 'Y',
      },
      {
        Statute: 'RCRA',
        EPASystem: 'RCRAInfo',
        SourceID: 'WAD980982037',
        ActionType: 'WRITTEN INFORMAL',
        LeadAgency: 'EPA',
        NoticeDate: '01/17/2023',
        EnfIdentifier: '001',
        OfficialFlag: 'Y',
      },
    ],
  },
};

/**
 * `echo_rest_services.get_facility_info?p_st=MN&p_fn={3M}&responseset=5`, captured 2026-12-25 (#87)
 * — 165 matches; ECHO echoes `p_fn` as `{3M}` in QueryParameters.
 */
export const FACILITY_SEARCH_MN_BRACED_3M = {
  Results: {
    Message: 'Success',
    QueryID: '152',
    QueryRows: '165',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_fn', QV: '{3M}' },
      { QP: 'p_st', QV: 'MN' },
      { QP: 'responseset', QV: '5' },
    ],
  },
};

/**
 * `echo_rest_services.get_facility_info?p_st=LA&p_ncs=325&responseset=5&qcolumns=...`,
 * captured 2026-12-25 (#97) — 702 facilities with qcolumns including 37 and 138.
 */
export const FACILITY_SEARCH_LA_NAICS_325 = {
  Results: {
    Message: 'Success',
    QueryID: '840',
    QueryRows: '702',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_st', QV: 'LA' },
      { QP: 'p_ncs', QV: '325' },
      { QP: 'responseset', QV: '5' },
      { QP: 'qcolumns', QV: '1,2,3,4,5,6,7,19,20,28,37,38,43,62,70,83,93,100,101,102,103,138' },
    ],
  },
};

/**
 * `echo_rest_services.get_qid?qid=840&pageno=1&newsort=138&descending=Y&qcolumns=...`,
 * captured 2026-12-25 (#97) — top TRI on-site releases in LA NAICS 325, trimmed to rows exercising
 * zero noncompliance (`"0"`) and null TRI releases (`null`) alongside positive values.
 */
export const FACILITY_SEARCH_LA_NAICS_325_SORT138_P1 = {
  Results: {
    Message: 'Working',
    QueryRows: '702',
    QueryID: '840',
    PageNo: '1',
    Facilities: [
      {
        FacName: 'BAYER CROPSCIENCE LP - LULING SITE',
        FacStreet: '12501 RIVER RD',
        FacCity: 'LULING',
        FacState: 'LA',
        FacZip: '70070',
        RegistryID: '110015670521',
        FacCounty: 'ST. CHARLES',
        FacLat: '29.92444',
        FacLong: '-90.352217',
        TRIIDs: '70070MNSNTRIVER',
        FacQtrsWithNC: '0',
        FacComplianceStatus: 'No Violation Identified',
        FacInspectionCount: '6',
        FacTotalPenalties: '$300',
        TRIReleasesTransfers: '17808550',
        FacFIPSCode: '22089',
        FacDerivedStctyFIPS: '22089',
        AIRFlag: 'Y',
        NPDESFlag: 'Y',
        SDWISFlag: 'N',
        RCRAFlag: 'Y',
        TRIOnSiteReleases: '17792814',
      },
      {
        FacName: 'PREMIER CHEMICAL TECHNOLOGIES',
        FacStreet: '109 RIDONA DRIVE',
        FacCity: 'LAFAYETTE',
        FacState: 'LA',
        FacZip: '70508',
        RegistryID: '110045975771',
        FacCounty: 'LAFAYETTE',
        FacLat: '30.16711',
        FacLong: '-91.994',
        TRIIDs: null,
        FacQtrsWithNC: '12',
        FacComplianceStatus: 'Significant Violation',
        FacInspectionCount: '1',
        FacTotalPenalties: '$0',
        TRIReleasesTransfers: null,
        FacFIPSCode: '22055',
        FacDerivedStctyFIPS: '22055',
        AIRFlag: 'N',
        NPDESFlag: 'N',
        SDWISFlag: 'N',
        RCRAFlag: 'Y',
        TRIOnSiteReleases: null,
      },
    ],
  },
};

/**
 * `case_rest_services.get_case_info?p_state=LA&p_from_date=01/01/2020&...`, captured 2026-12-25
 * (#97) — 494 cases.
 */
export const CASE_INFO_LA_2020 = {
  Results: {
    Message: 'Success',
    QueryID: '804',
    QueryRows: '494',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_milestone', QV: 'CMF,CPOA' },
      { QP: 'p_from_date', QV: '01/01/2020' },
      { QP: 'p_to_date', QV: '12/25/2026' },
      { QP: 'p_name_type', QV: 'ANY' },
      { QP: 'p_state', QV: 'LA' },
      { QP: 'responseset', QV: '5' },
      { QP: 'mapset', QV: '2000' },
    ],
  },
};

/**
 * `case_rest_services.get_qid?qid=804&pageno=1&newsort=13&descending=Y`, captured 2026-12-25 (#97)
 * — top 2 Louisiana cases by federal penalty.
 */
export const CASE_PAGE_LA_2020_SORT13_P1 = {
  Results: {
    Message: 'Working',
    QueryRows: '494',
    QueryID: '804',
    PageNo: '1',
    Cases: [
      {
        CaseNumber: '06-2015-1836',
        CaseName: 'Churchill Downs Louisiana Horseracing Co., LLC',
        CaseCategoryCode: 'JDC',
        CaseCategoryDesc: 'Judicial',
        CaseStatusCode: 'CLS',
        CaseStatusDesc: 'Closed',
        PrimaryLaw: 'CWA',
        PrimarySection: '301/402',
        DateFiled: '09/29/2020',
        SettlementDate: '10/05/2021',
        FedPenalty: '$2,790,000.00',
        SEPCost: '$0.00',
        TotalCompActionAmt: '$0.00',
        CivilCriminalIndicator: 'CI',
        DateClosed: '08/06/2026',
        EnfOutcome: 'Final Order With Penalty',
        CostRecovery: '$0.00',
        Lead: 'EPA',
        StateLocPenaltyAmt: '$0.00',
      },
      {
        CaseNumber: '06-2014-3400',
        CaseName: 'Union Carbide Corp/Dow Chemical-4 Sites-CAA Consent Decree (HQ Lead)-2021',
        CaseCategoryCode: 'JDC',
        CaseCategoryDesc: 'Judicial',
        CaseStatusCode: 'FOE',
        CaseStatusDesc: 'Final Order Entered',
        PrimaryLaw: 'CAA',
        PrimarySection: '111',
        DateFiled: '01/19/2021',
        SettlementDate: '06/10/2021',
        FedPenalty: '$2,325,000.00',
        SEPCost: '$0.00',
        TotalCompActionAmt: '$294,000,000.00',
        CivilCriminalIndicator: 'CI',
        DateClosed: null,
        EnfOutcome: 'Final Order With Penalty',
        CostRecovery: '$0.00',
        Lead: 'EPA',
        StateLocPenaltyAmt: '$675,000.00',
      },
    ],
  },
};

/**
 * `case_rest_services.get_case_info?p_facility_id=110000506079&responseset=5`, captured
 * 2026-12-25 (#99) — 31 civil cases for EQUISTAR CHEMICALS.
 */
export const CASE_INFO_FACILITY_110000506079 = {
  Results: {
    Message: 'Success',
    QueryID: '580',
    QueryRows: '31',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_name_type', QV: 'ANY' },
      { QP: 'p_facility_id', QV: '110000506079' },
      { QP: 'responseset', QV: '5' },
      { QP: 'mapset', QV: '2000' },
    ],
  },
};

/**
 * `case_rest_services.get_case_info?p_facility_id=110000506079&p_civil_criminal_indicator=CR`,
 * captured 2026-12-25 (#99) — 0 matches because criminal cases carry no facility ID.
 */
export const CASE_INFO_FACILITY_110000506079_CR = {
  Results: {
    Message: 'Success',
    QueryID: '584',
    QueryRows: '0',
    QueryParameters: [
      { QP: 'output', QV: 'JSON' },
      { QP: 'p_name_type', QV: 'ANY' },
      { QP: 'p_facility_id', QV: '110000506079' },
      { QP: 'p_civil_criminal_indicator', QV: 'CR' },
      { QP: 'responseset', QV: '5' },
      { QP: 'mapset', QV: '2000' },
    ],
    Cases: [],
  },
};
