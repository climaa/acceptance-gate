Feature: Sample mode

  @smoke
  Scenario: Sample data is badged on the console
    When I visit the sample console
    Then the sample badge is visible

  Scenario: Sample data is badged on the report
    When I visit the sample console
    And I open the sample report
    Then the sample badge is visible

  Scenario: Job controls are disabled in sample mode
    When I visit the sample console
    Then starting a job is disabled with an explanation

  Scenario: Destructive controls are absent in sample mode
    When I visit the sample console
    Then nothing on the console offers to delete or prune
    When I open the sample report
    Then the report offers no delete either

  Scenario: The sample set opens on the sample console
    When I visit the sample console
    And I open the sample set
    Then I see its screenshots
    And nothing on the page offers to delete or prune
