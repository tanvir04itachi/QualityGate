# Try the release workflow

1. Open the local app, choose **Explore fictional demo**, then choose **QA Lead**. Quality gates shows the failed mandatory slot and unresolved Critical defect.
2. Switch to **Developer**. Open the assigned checkout defect. Register availability of RC2 on QA staging, start the fix, record RC2 as the fixed build and request retest.
3. As **QA Lead**, create a cycle with the active plan, RC2 and QA staging. Add the five approved test cases as distinct slots assigned to the QA Engineer, then start the cycle.
4. As **Project Manager**, open the December release and freeze a new baseline with RC2, the current policy, five requirement revisions and the new slots. As **QA Lead**, start testing.
5. As **QA Engineer**, record an observed result on each new slot and verify the defect using the matching passed RC2 retest.
6. As **QA Lead**, evaluate, request QA review and sign off. As **Release Manager**, authorize and separately record the fictional deployment.
7. Inspect release version history and the project audit events. To see invalidation, begin another retest after authorization and before deployment. The release returns to Testing and requires fresh evidence and decisions.

All five actors belong to the same ephemeral fictional organization. A new demo begins with a fresh organization and different identities.

