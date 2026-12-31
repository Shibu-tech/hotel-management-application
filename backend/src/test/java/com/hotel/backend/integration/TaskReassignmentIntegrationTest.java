package com.hotel.backend.integration;

import com.hotel.backend.dto.TaskReassignmentDtos.ApproveReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.CreateReassignmentRequest;
import com.hotel.backend.dto.TaskReassignmentDtos.ReplacementRecommendationDto;
import com.hotel.backend.dto.TaskReassignmentDtos.TaskReassignmentDto;
import com.hotel.backend.model.Department;
import com.hotel.backend.model.FrontDeskNotification;
import com.hotel.backend.model.Hotel;
import com.hotel.backend.model.MaintenanceIssue;
import com.hotel.backend.model.Role;
import com.hotel.backend.model.User;
import com.hotel.backend.repository.DepartmentRepository;
import com.hotel.backend.repository.FrontDeskNotificationRepository;
import com.hotel.backend.repository.HotelRepository;
import com.hotel.backend.repository.MaintenanceIssueRepository;
import com.hotel.backend.repository.TaskReassignmentRequestRepository;
import com.hotel.backend.repository.UserRepository;
import com.hotel.backend.security.AuthenticatedUserPrincipal;
import com.hotel.backend.service.TaskReassignmentService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
class TaskReassignmentIntegrationTest {

    @Autowired private TaskReassignmentService reassignmentService;
    @Autowired private HotelRepository hotelRepository;
    @Autowired private DepartmentRepository departmentRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private MaintenanceIssueRepository maintenanceIssueRepository;
    @Autowired private TaskReassignmentRequestRepository reassignmentRepository;
    @Autowired private FrontDeskNotificationRepository notificationRepository;

    private Hotel hotel;
    private Department maintDept;
    private User requester;
    private User bestReplacement;
    private User offDutyColleague;
    private User supervisor;
    private MaintenanceIssue issue;

    @BeforeEach
    void setUp() {
        String suffix = UUID.randomUUID().toString().substring(0, 6);
        hotel = new Hotel();
        hotel.setName("Reassign Test Hotel " + suffix);
        hotel.setSlug("reassign-test-" + suffix);
        hotel = hotelRepository.save(hotel);

        maintDept = new Department();
        maintDept.setHotel(hotel);
        maintDept.setName("Maintenance & Engineering");
        maintDept = departmentRepository.save(maintDept);

        requester = userRepository.save(User.builder()
                .email("req-" + suffix + "@test.com")
                .password("encoded-password")
                .fullName("Raja Requester")
                .role(Role.FULFILLER)
                .employeeCode("FUL-101")
                .hotel(hotel)
                .department(maintDept)
                .dutyStatus("ON_DUTY")
                .active(true)
                .build());

        bestReplacement = userRepository.save(User.builder()
                .email("rep-" + suffix + "@test.com")
                .password("encoded-password")
                .fullName("Suvam Replacement")
                .role(Role.FULFILLER)
                .employeeCode("FUL-102")
                .hotel(hotel)
                .department(maintDept)
                .dutyStatus("ON_DUTY")
                .active(true)
                .build());

        offDutyColleague = userRepository.save(User.builder()
                .email("off-" + suffix + "@test.com")
                .password("encoded-password")
                .fullName("Arjun OffDuty")
                .role(Role.FULFILLER)
                .employeeCode("FUL-103")
                .hotel(hotel)
                .department(maintDept)
                .dutyStatus("OFF_DUTY")
                .active(true)
                .build());

        supervisor = userRepository.save(User.builder()
                .email("sup-" + suffix + "@test.com")
                .password("encoded-password")
                .fullName("Aman Supervisor")
                .role(Role.SUPERVISOR)
                .employeeCode("SUP-100")
                .hotel(hotel)
                .department(maintDept)
                .dutyStatus("ON_DUTY")
                .active(true)
                .build());

        // Give bestReplacement a past completed Plumbing issue on Floor 1 to verify skill + location boost
        MaintenanceIssue past = new MaintenanceIssue();
        past.setHotel(hotel);
        past.setRoomNumber("112");
        past.setIssueRef("MT-112-PAST");
        past.setCategory("Plumbing");
        past.setTitle("Pipe tightened");
        past.setDescription("Resolved plumbing issue");
        past.setPriority("normal");
        past.setStatus("Completed");
        past.setAssigneeId(bestReplacement.getId());
        past.setAssigneeEmployeeCode(bestReplacement.getEmployeeCode());
        past.setAssigneeName(bestReplacement.getFullName());
        maintenanceIssueRepository.save(past);

        // Active task currently assigned to requester
        issue = new MaintenanceIssue();
        issue.setHotel(hotel);
        issue.setRoomNumber("113");
        issue.setIssueRef("MT-113-LIVE");
        issue.setCategory("Plumbing");
        issue.setTitle("Tap leakage in bathroom");
        issue.setDescription("Hot water tap dripping continuously");
        issue.setPriority("urgent");
        issue.setStatus("Assigned");
        issue.setAssigneeId(requester.getId());
        issue.setAssigneeEmployeeCode(requester.getEmployeeCode());
        issue.setAssigneeName(requester.getFullName());
        issue = maintenanceIssueRepository.save(issue);
    }

    @AfterEach
    void tearDown() {
        notificationRepository.deleteAll(notificationRepository.findByHotelIdAndIsReadFalseOrderByCreatedAtDesc(hotel.getId()));
        reassignmentRepository.deleteAll(reassignmentRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId()));
        maintenanceIssueRepository.deleteAll(maintenanceIssueRepository.findByHotelIdOrderByCreatedAtDesc(hotel.getId()));
        userRepository.deleteByHotelId(hotel.getId());
        departmentRepository.deleteByHotelId(hotel.getId());
        hotelRepository.deleteById(hotel.getId());
    }

    @Test
    void fullSixStepTaskReassignmentWorkflow() {
        // Step 1: Employee submits reassignment request
        AuthenticatedUserPrincipal reqPrincipal = AuthenticatedUserPrincipal.fromUser(requester);
        TaskReassignmentDto created = reassignmentService.createRequest(
                hotel.getSlug(),
                new CreateReassignmentRequest(
                        "MAINTENANCE",
                        String.valueOf(issue.getId()),
                        issue.getIssueRef(),
                        issue.getTitle(),
                        issue.getCategory(),
                        maintDept.getName(),
                        issue.getRoomNumber(),
                        "Floor 1",
                        issue.getPriority(),
                        "Urgent electrical leak on Floor 3 requires my attention"
                ),
                reqPrincipal
        );
        assertThat(created.id()).isNotNull();
        assertThat(created.status()).isEqualTo("PENDING");
        assertThat(created.requesterName()).isEqualTo("Raja Requester");

        // Step 2 & 3: Supervisor sees request with employee details, task details & reason
        List<TaskReassignmentDto> list = reassignmentService.listForHotel(hotel.getSlug(), "Maintenance & Engineering", null);
        assertThat(list).hasSize(1);
        TaskReassignmentDto fetched = list.get(0);
        assertThat(fetched.requesterEmployeeCode()).isEqualTo("FUL-101");
        assertThat(fetched.taskTitle()).isEqualTo("Tap leakage in bathroom");
        assertThat(fetched.roomNumber()).isEqualTo("113");
        assertThat(fetched.reason()).contains("Urgent electrical leak");

        // Step 4: System recommends replacement employees (ranked by duty status, capacity, skills, location)
        List<ReplacementRecommendationDto> recs = reassignmentService.getRecommendations(hotel.getSlug(), created.id());
        assertThat(recs).hasSize(2); // requester excluded
        assertThat(recs.get(0).userId()).isEqualTo(bestReplacement.getId());
        assertThat(recs.get(0).recommended()).isTrue();
        assertThat(recs.get(0).score()).isGreaterThan(recs.get(1).score());
        assertThat(recs.get(0).matchReasons()).anyMatch(r -> r.toLowerCase().contains("on duty"));
        assertThat(recs.get(0).matchReasons()).anyMatch(r -> r.toLowerCase().contains("skill"));
        assertThat(recs.get(1).userId()).isEqualTo(offDutyColleague.getId());
        assertThat(recs.get(1).recommended()).isFalse();

        // Step 5 & 6: Supervisor approves transfer to selected replacement; task transferred & BOTH employees notified
        AuthenticatedUserPrincipal supPrincipal = AuthenticatedUserPrincipal.fromUser(supervisor);
        TaskReassignmentDto approved = reassignmentService.approveRequest(
                hotel.getSlug(),
                created.id(),
                new ApproveReassignmentRequest(bestReplacement.getId(), "Please handle right away"),
                supPrincipal
        );
        assertThat(approved.status()).isEqualTo("REASSIGNED");
        assertThat(approved.newAssigneeId()).isEqualTo(bestReplacement.getId());
        assertThat(approved.newAssigneeName()).isEqualTo("Suvam Replacement");
        assertThat(approved.reviewedBy()).isEqualTo("Aman Supervisor");

        MaintenanceIssue updatedIssue = maintenanceIssueRepository.findById(issue.getId()).orElseThrow();
        assertThat(updatedIssue.getAssigneeId()).isEqualTo(bestReplacement.getId());
        assertThat(updatedIssue.getAssigneeName()).isEqualTo("Suvam Replacement");
        assertThat(updatedIssue.getTimelineJson()).contains("Reassigned from Raja Requester to Suvam Replacement");

        List<FrontDeskNotification> notifications =
                notificationRepository.findByHotelIdAndIsReadFalseOrderByCreatedAtDesc(hotel.getId());
        assertThat(notifications).anyMatch(n ->
                "TASK_REASSIGNED_OUT".equals(n.getCategory()) && "Raja Requester".equals(n.getGuestName()));
        assertThat(notifications).anyMatch(n ->
                "TASK_REASSIGNED_IN".equals(n.getCategory()) && "Suvam Replacement".equals(n.getGuestName()));
    }
}
